package cv.osmekhin.notemaxxing;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * The next events and the nearest deadline on the home screen. The site leaves a list for two
 * weeks, and the widget draws itself from it, so it needs neither the internet nor the open app.
 */
public class WidgetProvider extends AppWidgetProvider {

    private static final String NEXT = "cv.osmekhin.notemaxxing.WIDGET_NEXT";
    private static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("EEE d MMM", Locale.UK);
    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("HH:mm", Locale.UK);

    /** Heights in dp, as in the layouts. */
    private static final int PADDING = 24, HEAD = 26, LABEL = 24, GAP = 4;

    private static SharedPreferences memory(Context context) {
        return context.getSharedPreferences("widget", Context.MODE_PRIVATE);
    }

    static void store(Context context, String items) {
        memory(context).edit().putString("items", items).apply();
        drawAll(context);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        if (NEXT.equals(intent.getAction())) drawAll(context);
        else super.onReceive(context, intent);
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        drawAll(context);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle options) {
        drawAll(context);
    }

    @Override
    public void onDisabled(Context context) {
        context.getSystemService(AlarmManager.class).cancel(wake(context));
    }

    private static void drawAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, WidgetProvider.class));
        if (ids.length == 0) return;
        long now = System.currentTimeMillis();
        List<Item> items = read(context, now);
        for (int id : ids) manager.updateAppWidget(id, draw(context, items, manager.getAppWidgetOptions(id)));

        // Again when the first event is over, or the day. It does not wake the phone up for that.
        long next = today().plusDays(1).atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli();
        if (items != null) for (Item i : items) next = Math.min(next, i.until);
        context.getSystemService(AlarmManager.class).setWindow(AlarmManager.RTC, next + 1000, 5 * 60_000, wake(context));
    }

    private static PendingIntent wake(Context context) {
        Intent intent = new Intent(context, WidgetProvider.class).setAction(NEXT);
        return PendingIntent.getBroadcast(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /* ---------- what there is ---------- */

    private static class Item {
        String title, place, path;
        long start, until;
        boolean allDay, due;
        /** Of the paper and of the ink: by day and by night. */
        int[] paper = new int[2], ink = new int[2];

        /** An event that goes on counts for today. */
        LocalDate day() {
            LocalDate day = date(start), today = today();
            return day.isBefore(today) ? today : day;
        }
    }

    /** Null if the site has not left anything yet. */
    private static List<Item> read(Context context, long now) {
        String text = memory(context).getString("items", null);
        if (text == null) return null;
        List<Item> items = new ArrayList<>();
        try {
            JSONArray all = new JSONArray(text);
            for (int n = 0; n < all.length(); n++) {
                JSONObject o = all.getJSONObject(n);
                Item i = new Item();
                i.start = o.getLong("start");
                i.until = o.getLong("until");
                if (i.until <= now) continue;
                i.title = o.getString("title");
                i.place = o.optString("place");
                i.path = o.getString("path");
                i.allDay = o.optBoolean("allDay");
                i.due = o.optBoolean("due");
                for (int k = 0; k < 2; k++) {
                    i.paper[k] = Color.parseColor(o.getJSONArray("paper").getString(k));
                    i.ink[k] = Color.parseColor(o.getJSONArray("ink").getString(k));
                }
                items.add(i);
            }
        } catch (JSONException | IllegalArgumentException e) {
            return null; // written by another version; the app will write it anew
        }
        return items;
    }

    private static LocalDate today() {
        return LocalDate.now();
    }

    private static LocalDate date(long time) {
        return Instant.ofEpochMilli(time).atZone(ZoneId.systemDefault()).toLocalDate();
    }

    private static String name(LocalDate day) {
        LocalDate today = today();
        return day.equals(today) ? "Today" : day.equals(today.plusDays(1)) ? "Tomorrow" : DAY.format(day);
    }

    private static String clock(Item i) {
        return i.allDay ? "" : TIME.format(Instant.ofEpochMilli(i.start).atZone(ZoneId.systemDefault()));
    }

    /* ---------- what it looks like ---------- */

    private static RemoteViews draw(Context context, List<Item> items, Bundle size) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget);
        views.setOnClickPendingIntent(android.R.id.background, open(context, "/"));
        views.removeAllViews(R.id.rows);
        if (items == null || items.isEmpty()) {
            views.setTextViewText(R.id.head, items == null ? "Open Notemaxxing once to see your calendar here" : "Nothing planned");
            return views;
        }

        // The sizes are given for both ways to hold the phone; these are the upright ones.
        int height = size.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0);
        boolean narrow = size.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 250) < 230;
        float font = context.getResources().getConfiguration().fontScale;
        int row = Math.round(Math.max(30, 20 * font + 8)) + GAP;
        int room = (height > 0 ? height : 140) - PADDING - Math.round(HEAD * Math.max(1, font));

        Item due = null;
        for (Item i : items) if (i.due && due == null) due = i;
        List<Item> shown = fill(items, room, row, font);
        // The nearest deadline gets the last line, but never the only one.
        List<Item> less = fill(items, room - row, row, font);
        boolean apart = due != null && !shown.contains(due) && !less.isEmpty();
        if (apart) shown = less;
        if (shown.isEmpty()) shown = items.subList(0, 1);

        LocalDate day = shown.get(0).day();
        views.setTextViewText(R.id.head, name(day));
        for (Item i : shown) {
            if (!i.day().equals(day)) {
                day = i.day();
                RemoteViews label = new RemoteViews(context.getPackageName(), R.layout.widget_day);
                label.setTextViewText(R.id.day, name(day));
                views.addView(R.id.rows, label);
            }
            views.addView(R.id.rows, row(context, i, clock(i), narrow));
        }
        if (apart) views.addView(R.id.rows, row(context, due, name(due.day()) + (narrow || due.allDay ? "" : " " + clock(due)), narrow));
        return views;
    }

    /** As many as there is room for, with a line for each new day. */
    private static List<Item> fill(List<Item> items, int room, int row, float font) {
        List<Item> shown = new ArrayList<>();
        LocalDate day = items.get(0).day();
        for (Item i : items) {
            if (!i.day().equals(day)) room -= Math.round(LABEL * Math.max(1, font));
            day = i.day();
            room -= row;
            if (room < -GAP) break;
            shown.add(i);
        }
        return shown;
    }

    private static RemoteViews row(Context context, Item i, String when, boolean narrow) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_row);
        views.setTextViewText(R.id.when, when);
        views.setTextViewText(R.id.title, i.title);
        views.setTextViewText(R.id.place, i.place);
        views.setViewVisibility(R.id.when, when.isEmpty() ? View.GONE : View.VISIBLE);
        views.setViewVisibility(R.id.place, i.place.isEmpty() || narrow ? View.GONE : View.VISIBLE);
        color(context, views, R.id.paper, "setColorFilter", i.paper);
        for (int id : new int[] { R.id.when, R.id.title, R.id.place }) color(context, views, id, "setTextColor", i.ink);
        views.setOnClickPendingIntent(R.id.row, open(context, i.path));
        return views;
    }

    /** From Android 12 on the colours change together with the theme, before that with the next drawing. */
    private static void color(Context context, RemoteViews views, int id, String method, int[] colors) {
        if (Build.VERSION.SDK_INT >= 31) {
            views.setColorInt(id, method, colors[0], colors[1]);
        } else {
            int mode = context.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
            views.setInt(id, method, colors[mode == Configuration.UI_MODE_NIGHT_YES ? 1 : 0]);
        }
    }

    private static PendingIntent open(Context context, String path) {
        Uri uri = Uri.parse("notemaxxing://open?path=" + Uri.encode(path));
        Intent intent = new Intent(Intent.ACTION_VIEW, uri, context, MainActivity.class);
        return PendingIntent.getActivity(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
}
