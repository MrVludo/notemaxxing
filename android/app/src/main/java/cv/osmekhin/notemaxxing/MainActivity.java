package cv.osmekhin.notemaxxing;

import android.os.Bundle;
import android.os.SystemClock;
import android.webkit.CookieManager;
import android.webkit.WebView;
import androidx.core.splashscreen.SplashScreen;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

/** A window with the site in it. What the phone adds is called from src/data/phone.ts. */
public class MainActivity extends BridgeActivity {

    private boolean drawn;

    @Override
    protected void onCreate(Bundle state) {
        // The opening screen stays until the page is there, but not for long if the network is slow.
        long latest = SystemClock.uptimeMillis() + 3000;
        SplashScreen.installSplashScreen(this).setKeepOnScreenCondition(() -> !drawn && SystemClock.uptimeMillis() < latest);
        registerPlugin(WidgetPlugin.class);
        super.onCreate(state);
        if (getBridge() == null) return; // no WebView on this phone
        getBridge().getWebView().setBackgroundColor(getColor(R.color.paper));
        getBridge().addWebViewListener(new WebViewListener() {
            @Override
            public void onPageCommitVisible(WebView view, String url) {
                drawn = true;
            }
        });
    }

    @Override
    public void onStop() {
        super.onStop();
        CookieManager.getInstance().flush(); // or a sign-in could be lost if the app is closed right after it
    }
}
