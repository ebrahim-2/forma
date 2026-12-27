package dev.forma.mobile.sera;

import android.app.Activity;
import android.content.Context;
import android.content.res.Configuration;
import android.graphics.Insets;
import android.graphics.Typeface;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.*;
import android.widget.*;
import android.window.OnBackInvokedDispatcher;
import android.window.OnBackInvokedCallback;

public final class Sera extends Activity {
    final String party = "Mira · 4 guests\n19:00–19:45 · 15 min reset";
    int step;
    boolean backReceived;
    LinearLayout column;
    TextView heading, details;
    Button action;
    Insets bars;
    final OnBackInvokedCallback back = () -> {
        backReceived = true;
        render(0, 1f);
    };

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        render(0, 1f);
        getWindow().getInsetsController().setSystemBarsAppearance(
            WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS,
            WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS);
    }

    int dp(int value) { return Math.round(value * getResources().getDisplayMetrics().density); }

    private TextView label(String copy, int size, boolean strong) {
        TextView field = new TextView(column.getContext());
        field.setText(copy);
        field.setTextSize(TypedValue.COMPLEX_UNIT_SP, size);
        field.setTextColor(0xff23352c);
        field.setTypeface(Typeface.DEFAULT, strong ? Typeface.BOLD : Typeface.NORMAL);
        field.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_YES);
        field.setPadding(0, 0, 0, dp(20));
        column.addView(field, -1, -2);
        return field;
    }

    void render(int next, float scale) {
        if (step == 1) getOnBackInvokedDispatcher().unregisterOnBackInvokedCallback(back);
        step = next;
        if (step == 1) getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
            OnBackInvokedDispatcher.PRIORITY_DEFAULT, back);
        Configuration config = new Configuration(getResources().getConfiguration());
        config.fontScale = scale;
        Context context = createConfigurationContext(config);
        column = new LinearLayout(context);
        column.setOrientation(LinearLayout.VERTICAL);
        column.setBackgroundColor(0xfffaf7f0);
        column.setOnApplyWindowInsetsListener((v, insets) -> {
            bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
            v.setPadding(bars.left + dp(24), bars.top + dp(30), bars.right + dp(24), bars.bottom + dp(24));
            return insets;
        });
        label("SERA   /   DINNER SERVICE", 13, true);
        heading = label(new String[]{"Table 4 just booked", "Check the details", "Table 3 reserved"}[step], 30, true);
        heading.setAccessibilityHeading(true);
        label(new String[]{"An online booking arrived first. Your guest details and time are saved.",
            "Table 3 · Garden", "Sample booking only. Nothing was sent."}[step], 17, false);
        details = label(party, 18, true);
        if (step < 2) {
            action = new Button(context);
            action.setText(step == 0 ? "Review table 3" : "Reserve table 3");
            action.setContentDescription(action.getText());
            action.setTextColor(0xffffffff);
            action.setBackgroundTintList(android.content.res.ColorStateList.valueOf(0xff175940));
            action.setAllCaps(false);
            action.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
            action.setMinHeight(dp(60));
            action.setOnClickListener(v -> render(step + 1, 1f));
            column.addView(action, -1, -2);
        }
        setContentView(column);
        column.requestApplyInsets();
    }
}
