package app.petrosub;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.graphics.PixelFormat;
import android.graphics.drawable.GradientDrawable;
import android.media.projection.MediaProjectionManager;
import android.net.Uri;
import android.os.Bundle;
import android.provider.Settings;
import android.text.TextUtils;
import android.util.DisplayMetrics;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.TextView;

import androidx.webkit.WebViewAssetLoader;

/**
 * One activity for both Android and Android TV.
 *
 * The UI is the web app in assets/www, loaded from a secure app origin so that
 * localStorage and the service worker work. The D-pad moves focus (the page handles
 * the arrow keys) and Back closes the open popup before leaving the app.
 *
 * The app also does the two things a page cannot do on a phone: record the screen
 * while the game is open in another app (ScreenService), and draw the subtitle line
 * over that game (a small overlay window). Both are offered to the page through one
 * bridge, `window.PetrosubNative`, and nothing here does any reading or translating.
 */
public class MainActivity extends Activity {

  private static final int REQUEST_CAPTURE = 31;
  private static MainActivity current;

  private WebView web;

  /** The overlay line drawn over the game, made the first time a line arrives. */
  private TextView overlay;
  private WindowManager overlayWindows;
  private WindowManager.LayoutParams overlayParams;
  private boolean overlayShown;

  @Override
  protected void onCreate(Bundle saved) {
    super.onCreate(saved);
    current = this;

    final WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
        .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
        .build();

    web = new WebView(this);
    web.setLayoutParams(new ViewGroup.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    web.setBackgroundColor(0xFF08090B);
    web.setFocusable(true);
    web.setFocusableInTouchMode(true);
    setContentView(web);

    WebSettings settings = web.getSettings();
    settings.setJavaScriptEnabled(true);
    settings.setDomStorageEnabled(true);
    settings.setDatabaseEnabled(false);
    settings.setAllowFileAccess(false);
    settings.setAllowContentAccess(false);
    settings.setMediaPlaybackRequiresUserGesture(false);
    settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
    settings.setCacheMode(WebSettings.LOAD_DEFAULT);
    // An app, not a page: no pinch zoom, and the page handles its own layout.
    settings.setSupportZoom(false);
    settings.setBuiltInZoomControls(false);
    settings.setDisplayZoomControls(false);

    web.addJavascriptInterface(new NativeBridge(), "PetrosubNative");

    web.setWebViewClient(new WebViewClient() {
      @Override
      public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        return loader.shouldInterceptRequest(request.getUrl());
      }
    });

    if (saved != null) {
      web.restoreState(saved);
    } else {
      web.loadUrl("https://appassets.androidplatform.net/assets/www/index.html");
    }
    web.requestFocus(View.FOCUS_DOWN);
  }

  /* ---------- what the service and the page say to each other ---------- */

  /** One frame from the screen recorder, pushed into the page. */
  public static void deliverFrame(String dataUrl) {
    final MainActivity host = current;
    if (host == null || dataUrl == null) return;
    host.runOnUiThread(() -> {
      if (host.web == null) return;
      host.web.evaluateJavascript(
          "window.__petrosubFrame&&window.__petrosubFrame('" + dataUrl + "')", null);
    });
  }

  /** The screen recorder's own state: it started, it was refused, it stopped. */
  public static void deliverState(String state) {
    final MainActivity host = current;
    if (host == null || state == null) return;
    host.runOnUiThread(() -> {
      if (host.web == null) return;
      host.web.evaluateJavascript(
          "window.__petrosubCaptureState&&window.__petrosubCaptureState('" + state + "')", null);
    });
  }

  private class NativeBridge {

    @JavascriptInterface
    public boolean captureSupported() {
      return true;
    }

    @JavascriptInterface
    public void startCapture() {
      runOnUiThread(() -> {
        // Android asks twice: once for the screen, once for drawing over other apps,
        // which is what puts the line on top of the game.
        if (!Settings.canDrawOverlays(MainActivity.this)) requestOverlayNow();
        MediaProjectionManager manager =
            (MediaProjectionManager) getSystemService(Context.MEDIA_PROJECTION_SERVICE);
        if (manager == null) {
          deliverState("denied");
          return;
        }
        startActivityForResult(manager.createScreenCaptureIntent(), REQUEST_CAPTURE);
      });
    }

    @JavascriptInterface
    public void stopCapture() {
      runOnUiThread(() -> {
        stopService(new Intent(MainActivity.this, ScreenService.class));
        hideOverlay();
      });
    }

    @JavascriptInterface
    public boolean overlayAllowed() {
      return Settings.canDrawOverlays(MainActivity.this);
    }

    @JavascriptInterface
    public void requestOverlay() {
      runOnUiThread(MainActivity.this::requestOverlayNow);
    }

    @JavascriptInterface
    public void showSubtitle(String text, String dir) {
      runOnUiThread(() -> showOverlay(text, dir));
    }

    @JavascriptInterface
    public void hideSubtitle() {
      runOnUiThread(MainActivity.this::hideOverlay);
    }
  }

  private void requestOverlayNow() {
    try {
      startActivity(new Intent(
          Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
          Uri.parse("package:" + getPackageName())));
    } catch (Exception error) {
      /* a device with no such screen: the app still reads the screen, just not over the game */
    }
  }

  @Override
  protected void onActivityResult(int requestCode, int resultCode, Intent data) {
    super.onActivityResult(requestCode, resultCode, data);
    if (requestCode != REQUEST_CAPTURE) return;
    if (resultCode != RESULT_OK || data == null) {
      deliverState("denied");
      return;
    }
    Intent service = new Intent(this, ScreenService.class);
    service.putExtra(ScreenService.EXTRA_RESULT, resultCode);
    service.putExtra(ScreenService.EXTRA_DATA, data);
    startForegroundService(service);
    deliverState("started");
  }

  /* ---------- the line over the game ---------- */

  private void showOverlay(String text, String dir) {
    if (text == null || text.isEmpty() || !Settings.canDrawOverlays(this)) return;
    if (overlay == null) buildOverlay();
    overlay.setText(text);
    overlay.setTextDirection("rtl".equals(dir) ? View.TEXT_DIRECTION_RTL : View.TEXT_DIRECTION_LTR);
    if (!overlayShown && overlayParams != null) {
      try {
        overlayWindows.addView(overlay, overlayParams);
        overlayShown = true;
      } catch (Exception error) {
        return;
      }
    }
    overlay.setVisibility(View.VISIBLE);
  }

  private void hideOverlay() {
    if (overlay == null || !overlayShown) return;
    try {
      overlayWindows.removeView(overlay);
    } catch (Exception error) {
      /* already gone */
    }
    overlayShown = false;
  }

  private void buildOverlay() {
    overlayWindows = (WindowManager) getSystemService(Context.WINDOW_SERVICE);
    DisplayMetrics metrics = new DisplayMetrics();
    overlayWindows.getDefaultDisplay().getRealMetrics(metrics);

    overlay = new TextView(this);
    overlay.setTextColor(0xFFE8E8E8);
    overlay.setTextSize(TypedValue.COMPLEX_UNIT_SP, 22);
    overlay.setGravity(Gravity.CENTER);
    overlay.setPadding(28, 14, 28, 14);
    overlay.setMaxLines(3);
    overlay.setEllipsize(TextUtils.TruncateAt.END);
    GradientDrawable background = new GradientDrawable();
    background.setColor(0xD908090B);
    background.setCornerRadius(14f * metrics.density);
    overlay.setBackground(background);

    overlayParams = new WindowManager.LayoutParams(
        (int) (metrics.widthPixels * 0.9),
        WindowManager.LayoutParams.WRAP_CONTENT,
        WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
        WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
            | WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE
            | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
        PixelFormat.TRANSLUCENT);
    overlayParams.gravity = Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL;
    overlayParams.y = (int) (metrics.heightPixels * 0.10);
  }

  @Override
  protected void onSaveInstanceState(Bundle out) {
    super.onSaveInstanceState(out);
    web.saveState(out);
  }

  @Override
  public boolean onKeyDown(int keyCode, KeyEvent event) {
    if (keyCode == KeyEvent.KEYCODE_BACK) {
      // One tap closes what is open first: the sheet, then the live screen.
      // Only when the setup page is what is on screen does the app leave.
      web.evaluateJavascript(
          "(function(){"
              + "var s=document.getElementById('sheet');"
              + "if(s&&!s.hidden){var c=document.getElementById('sheet-close');"
              + "if(c)c.click();return 'handled';}"
              + "var l=document.getElementById('live');"
              + "if(l&&!l.hidden){var e=document.getElementById('live-exit');"
              + "if(e)e.click();return 'handled';}"
              + "return 'exit';"
              + "})()",
          value -> {
            if (!"\"handled\"".equals(value)) finish();
          });
      return true;
    }
    return super.onKeyDown(keyCode, event);
  }

  @Override
  protected void onPause() {
    // While the screen is being recorded the game is in another app: the page has to
    // keep working in the background, so it is not paused with the activity.
    if (!ScreenService.running) web.onPause();
    super.onPause();
  }

  @Override
  protected void onResume() {
    super.onResume();
    web.onResume();
  }

  @Override
  protected void onDestroy() {
    current = null;
    stopService(new Intent(this, ScreenService.class));
    hideOverlay();
    if (web != null) {
      ViewGroup parent = (ViewGroup) web.getParent();
      if (parent != null) parent.removeView(web);
      web.destroy();
      web = null;
    }
    super.onDestroy();
  }
}

