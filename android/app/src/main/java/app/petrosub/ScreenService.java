package app.petrosub;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.PixelFormat;
import android.hardware.display.DisplayManager;
import android.hardware.display.VirtualDisplay;
import android.media.Image;
import android.media.ImageReader;
import android.media.projection.MediaProjection;
import android.media.projection.MediaProjectionManager;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.util.Base64;
import android.util.DisplayMetrics;
import android.view.WindowManager;

import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;

/**
 * Records this device's own screen and hands each frame to the page.
 *
 * A page cannot record the screen inside an app, so the app does it: the user allows
 * screen recording once, a foreground service keeps capturing while the game is open
 * in another app (Remote Play, the Xbox app, a cloud stream), and every frame goes to
 * the web app as a JPEG data URL. The OCR and the translation stay in the page, so
 * there is one implementation of the reading, not a second one written in Java.
 */
public class ScreenService extends Service {

  public static final String ACTION_STOP = "app.petrosub.action.STOP";
  public static final String EXTRA_RESULT = "result";
  public static final String EXTRA_DATA = "data";

  private static final String CHANNEL = "petrosub-screen";
  private static final int NOTIFY_ID = 7;
  /** One frame per read is plenty: OCR takes about that long anyway. */
  private static final long FRAME_MS = 1400;
  private static final int MAX_WIDTH = 720;
  private static final int JPEG_QUALITY = 62;

  /** True while a projection runs, so the activity leaves the page running in the background. */
  public static volatile boolean running = false;

  private MediaProjection projection;
  private VirtualDisplay display;
  private ImageReader reader;
  private HandlerThread thread;
  private Handler handler;
  private int width;
  private int height;

  private final Runnable grab = new Runnable() {
    @Override
    public void run() {
      if (!running || reader == null) return;
      Image image = null;
      try {
        image = reader.acquireLatestImage();
        if (image != null) send(image);
      } catch (Exception error) {
        /* a frame that could not be read is dropped, never shown */
      } finally {
        if (image != null) image.close();
      }
      if (running && handler != null) handler.postDelayed(this, FRAME_MS);
    }
  };

  @Override
  public int onStartCommand(Intent intent, int flags, int startId) {
    if (intent == null || ACTION_STOP.equals(intent.getAction())) {
      stopSelf();
      return START_NOT_STICKY;
    }
    // Android 14 wants the foreground service running before the projection is used.
    startForegroundNow();

    Intent data = intent.getParcelableExtra(EXTRA_DATA);
    int result = intent.getIntExtra(EXTRA_RESULT, 0);
    MediaProjectionManager manager =
        (MediaProjectionManager) getSystemService(Context.MEDIA_PROJECTION_SERVICE);
    if (data == null || manager == null) {
      stopSelf();
      return START_NOT_STICKY;
    }
    projection = manager.getMediaProjection(result, data);
    if (projection == null) {
      stopSelf();
      return START_NOT_STICKY;
    }

    WindowManager windows = (WindowManager) getSystemService(Context.WINDOW_SERVICE);
    DisplayMetrics metrics = new DisplayMetrics();
    windows.getDefaultDisplay().getRealMetrics(metrics);
    double scale = Math.min(1.0, (double) MAX_WIDTH / Math.max(1, metrics.widthPixels));
    // Even sides: an odd stride makes the pixel copy below lie about its rows.
    width = Math.max(2, ((int) Math.round(metrics.widthPixels * scale) / 2) * 2);
    height = Math.max(2, ((int) Math.round(metrics.heightPixels * scale) / 2) * 2);

    thread = new HandlerThread("petrosub-screen");
    thread.start();
    handler = new Handler(thread.getLooper());
    reader = ImageReader.newInstance(width, height, PixelFormat.RGBA_8888, 2);
    projection.registerCallback(
        new MediaProjection.Callback() {
          @Override
          public void onStop() {
            stopSelf();
          }
        },
        handler);
    display =
        projection.createVirtualDisplay(
            "petrosub",
            width,
            height,
            metrics.densityDpi,
            DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,
            reader.getSurface(),
            null,
            handler);

    running = true;
    handler.post(grab);
    return START_NOT_STICKY;
  }

  private void startForegroundNow() {
    NotificationManager manager = getSystemService(NotificationManager.class);
    if (manager != null) {
      manager.createNotificationChannel(
          new NotificationChannel(CHANNEL, getString(R.string.screen_channel), NotificationManager.IMPORTANCE_LOW));
    }
    Notification notification =
        new Notification.Builder(this, CHANNEL)
            .setContentTitle(getString(R.string.app_name))
            .setContentText(getString(R.string.screen_notice))
            .setSmallIcon(R.drawable.ic_launcher_foreground)
            .setOngoing(true)
            .build();
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      startForeground(NOTIFY_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION);
    } else {
      startForeground(NOTIFY_ID, notification);
    }
  }

  /** One captured frame, downscaled and as a JPEG, handed straight to the page. */
  private void send(Image image) {
    Image.Plane plane = image.getPlanes()[0];
    ByteBuffer buffer = plane.getBuffer();
    int pixelStride = Math.max(1, plane.getPixelStride());
    int rowStride = plane.getRowStride();
    int padding = Math.max(0, rowStride - pixelStride * width);
    int padded = width + padding / pixelStride;
    Bitmap paddedBitmap = Bitmap.createBitmap(padded, height, Bitmap.Config.ARGB_8888);
    paddedBitmap.copyPixelsFromBuffer(buffer);
    Bitmap frame = padded == width ? paddedBitmap : Bitmap.createBitmap(paddedBitmap, 0, 0, width, height);
    if (frame != paddedBitmap) paddedBitmap.recycle();
    ByteArrayOutputStream bytes = new ByteArrayOutputStream();
    frame.compress(Bitmap.CompressFormat.JPEG, JPEG_QUALITY, bytes);
    frame.recycle();
    String data = "data:image/jpeg;base64," + Base64.encodeToString(bytes.toByteArray(), Base64.NO_WRAP);
    MainActivity.deliverFrame(data);
  }

  @Override
  public void onDestroy() {
    boolean was = running;
    running = false;
    if (handler != null) handler.removeCallbacksAndMessages(null);
    if (display != null) display.release();
    if (reader != null) reader.close();
    if (projection != null) projection.stop();
    if (thread != null) thread.quitSafely();
    display = null;
    reader = null;
    projection = null;
    handler = null;
    thread = null;
    if (was) MainActivity.deliverState("stopped");
    super.onDestroy();
  }

  @Override
  public IBinder onBind(Intent intent) {
    return null;
  }
}
