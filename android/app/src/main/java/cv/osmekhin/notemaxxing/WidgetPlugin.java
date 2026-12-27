package cv.osmekhin.notemaxxing;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Lets the site say what the widget shows; see src/data/phone.ts. */
@CapacitorPlugin(name = "Widget")
public class WidgetPlugin extends Plugin {

    @PluginMethod
    public void show(PluginCall call) {
        WidgetProvider.store(getContext(), call.getString("items", "[]"));
        call.resolve();
    }
}
