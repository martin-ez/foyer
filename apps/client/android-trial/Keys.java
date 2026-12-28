import android.os.SystemClock;
import android.view.InputDevice;
import android.view.InputEvent;
import android.view.MotionEvent;
import java.lang.reflect.Method;

/** Touches points of the screen, one every so many milliseconds: `Keys <every> <x,y> <x,y> ...`. */
public class Keys {
  public static void main(String[] args) throws Exception {
    Object input;
    try {
      Class<?> global = Class.forName("android.hardware.input.InputManagerGlobal");
      input = global.getMethod("getInstance").invoke(null);
    } catch (ClassNotFoundException old) {
      Class<?> manager = Class.forName("android.hardware.input.InputManager");
      input = manager.getMethod("getInstance").invoke(null);
    }
    Method inject = input.getClass().getMethod("injectInputEvent", InputEvent.class, int.class);
    long every = Long.parseLong(args[0]);
    long held = Math.min(45, every / 2);
    long at = SystemClock.uptimeMillis() + 200;
    long latest = 0;
    for (int i = 1; i < args.length; i++, at += every) {
      String[] point = args[i].split(",");
      float x = Float.parseFloat(point[0]);
      float y = Float.parseFloat(point[1]);
      waitUntil(at);
      latest = Math.max(latest, SystemClock.uptimeMillis() - at);
      touch(inject, input, at, at, MotionEvent.ACTION_DOWN, x, y);
      waitUntil(at + held);
      touch(inject, input, at, at + held, MotionEvent.ACTION_UP, x, y);
    }
    System.out.println("latest " + latest + " ms");
  }

  static void waitUntil(long time) {
    long left = time - SystemClock.uptimeMillis();
    if (left > 0) SystemClock.sleep(left);
  }

  static void touch(Method inject, Object input, long down, long now, int action, float x, float y)
      throws Exception {
    MotionEvent event = MotionEvent.obtain(down, now, action, x, y, 1f, 0.05f, 0, 1f, 1f, 0, 0);
    event.setSource(InputDevice.SOURCE_TOUCHSCREEN);
    inject.invoke(input, event, 0);
    event.recycle();
  }
}
