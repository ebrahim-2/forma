package dev.forma.mobile.sera;

import android.app.*;
import android.content.Intent;
import android.graphics.*;
import android.os.*;
import android.view.*;
import android.view.accessibility.AccessibilityNodeInfo;
import android.widget.TextView;
import java.io.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;
import org.json.*;

public final class Proof extends Instrumentation {
    final JSONObject checks = new JSONObject(), metrics = new JSONObject();
    Sera screen;
    String run;
    @Override public void onCreate(Bundle args) {
        super.onCreate(args);
        run = java.util.UUID.fromString(args.getString("run")).toString();
        start();
    }

    void settle() {
        waitForIdleSync();
        SystemClock.sleep(280);
        waitForIdleSync();
    }

    void inspect(String category) {
        runOnMainSync(() -> {
            try {
                Insets insets = screen.bars;
                View root = screen.column;
                Rect safe = new Rect(insets.left, insets.top, root.getWidth()-insets.right, root.getHeight()-insets.bottom);
                boolean fits = insets.top > 0 && insets.bottom > 0, labels = true, textFits = true;
                for (int i=0; i<screen.column.getChildCount(); i++) {
                    TextView v = (TextView)screen.column.getChildAt(i);
                    fits &= safe.contains(v.getLeft(), v.getTop(), v.getRight(), v.getBottom());
                    AccessibilityNodeInfo info = v.createAccessibilityNodeInfo();
                    labels &= info.getText() != null && info.getText().length() > 0;
                    android.text.Layout layout = v.getLayout();
                    textFits &= layout != null && layout.getLineCount() > 0 &&
                        layout.getHeight() <= v.getHeight()-v.getPaddingTop()-v.getPaddingBottom()+1;
                    for (int line=0; layout!=null && line<layout.getLineCount(); line++) {
                        textFits &= layout.getEllipsisCount(line) == 0 && layout.getLineWidth(line) <= layout.getWidth()+1;
                    }
                }
                AccessibilityNodeInfo button = screen.action.createAccessibilityNodeInfo();
                checks.put("labels-"+category, labels && screen.heading.isAccessibilityHeading() &&
                    button.isClickable() && "Review table 3".contentEquals(button.getContentDescription()));
                checks.put("safeArea-"+category, fits);
                checks.put("textFits-"+category, textFits);
                checks.put("target-"+category, Math.min(screen.action.getHeight(), screen.action.getWidth()) >= screen.dp(48));
                metrics.put(category, new JSONObject().put("safeInsetsPx",
                    new JSONArray(new int[]{insets.top,insets.right,insets.bottom,insets.left}))
                    .put("buttonPx", new JSONArray(new int[]{screen.action.getWidth(),screen.action.getHeight()}))
                    .put("buttonLabel", button.getContentDescription().toString())
                    .put("detailsPx", screen.details.getTextSize())
                    .put("scale", screen.column.getResources().getConfiguration().fontScale));
            } catch (JSONException error) { throw new RuntimeException(error); }
        });
    }

    boolean at(int step) {
        final boolean[] result = new boolean[1];
        String title = new String[]{"Table 4 just booked", "Check the details", "Table 3 reserved"}[step];
        runOnMainSync(() -> result[0] = !screen.isFinishing() && screen.step == step &&
            title.contentEquals(screen.heading.getText()) &&
            "Mira · 4 guests\n19:00–19:45 · 15 min reset".contentEquals(screen.details.getText()));
        return result[0];
    }

    void capture() throws Exception {
        View decor = screen.getWindow().getDecorView();
        Bitmap image = Bitmap.createBitmap(decor.getWidth(), decor.getHeight(), Bitmap.Config.ARGB_8888);
        AtomicInteger code = new AtomicInteger(-1);
        CountDownLatch completed = new CountDownLatch(1);
        runOnMainSync(() -> PixelCopy.request(screen.getWindow(), image,
            value -> { code.set(value); completed.countDown(); }, new Handler(Looper.getMainLooper())));
        if (!completed.await(5, TimeUnit.SECONDS) || code.get() != PixelCopy.SUCCESS) throw new IOException("PixelCopy failed");
        try (OutputStream out = screen.openFileOutput(run+".png", 0)) {
            checks.put("rendered", image.compress(Bitmap.CompressFormat.PNG, 100, out));
        }
    }

    @Override public void onStart() {
        Bundle status = new Bundle();
        try {
            screen = (Sera)startActivitySync(new Intent(getTargetContext(), Sera.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            settle();
            inspect("regular");
            capture();
            runOnMainSync(() -> screen.render(0, 1.4f));
            settle();
            inspect("expanded");
            checks.put("textScaled", metrics.getJSONObject("expanded").getDouble("detailsPx") >
                metrics.getJSONObject("regular").getDouble("detailsPx"));
            runOnMainSync(() -> screen.action.performClick());
            settle();
            checks.put("review", at(1));
            if (!screen.hasWindowFocus() || !at(1)) throw new IllegalStateException("Fixture lost focus before Back");
            sendKeyDownUpSync(KeyEvent.KEYCODE_BACK);
            settle();
            checks.put("back", screen.backReceived && at(0));
            if (at(0)) runOnMainSync(() -> screen.action.performClick());
            settle();
            if (at(1)) runOnMainSync(() -> screen.action.performClick());
            settle();
            checks.put("confirmed", at(2));
            JSONObject report = new JSONObject().put("run", run).put("checks", checks).put("metrics", metrics)
                .put("os", Build.VERSION.RELEASE).put("sdk", Build.VERSION.SDK_INT)
                .put("screenScale", screen.getResources().getDisplayMetrics().density);
            try (OutputStream out = screen.openFileOutput(run+".json", 0)) {
                out.write(report.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8));
            }
            status.putString("report", run);
            finish(Activity.RESULT_OK, status);
        } catch (Exception error) {
            status.putString("error", error.toString());
            finish(Activity.RESULT_CANCELED, status);
        }
    }
}
