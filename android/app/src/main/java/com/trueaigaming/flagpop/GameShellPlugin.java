package com.trueaigaming.flagpop;

import android.app.Activity;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.ActivityInfo;
import android.os.Build;
import android.os.PowerManager;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONObject;

/**
 * Flag Pop's small native plugin, "GameShell" on the web side (src/appshell.ts).
 * Mirrors ios/App/App/CapacitorView.swift: orientation lock and OS battery saver.
 */
@CapacitorPlugin(name = "GameShell")
public class GameShellPlugin extends Plugin {

    private BroadcastReceiver powerReceiver;

    @Override
    public void load() {
        applyHold(readUprightFromSave());
        IntentFilter filter = new IntentFilter(PowerManager.ACTION_POWER_SAVE_MODE_CHANGED);
        powerReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                JSObject data = new JSObject();
                data.put("lowPower", isPowerSaveMode());
                notifyListeners("power", data);
            }
        };
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            getContext().registerReceiver(powerReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
        } else {
            getContext().registerReceiver(powerReceiver, filter);
        }
    }

    @Override
    protected void handleOnDestroy() {
        if (powerReceiver != null) {
            try {
                getContext().unregisterReceiver(powerReceiver);
            } catch (IllegalArgumentException ignored) {
                // Already unregistered.
            }
            powerReceiver = null;
        }
    }

    /** { upright: Boolean }: landscape both ways, or also portrait in DS / Upright mode. */
    @PluginMethod
    public void hold(PluginCall call) {
        boolean upright = Boolean.TRUE.equals(call.getBoolean("upright", false));
        applyHold(upright);
        call.resolve();
    }

    /** { lowPower: Boolean }: Android battery saver, so the game can start this visit at 30 fps. */
    @PluginMethod
    public void power(PluginCall call) {
        JSObject data = new JSObject();
        data.put("lowPower", isPowerSaveMode());
        call.resolve(data);
    }

    private void applyHold(boolean upright) {
        Activity activity = getActivity();
        if (activity == null) {
            return;
        }
        activity.runOnUiThread(
            () ->
                activity.setRequestedOrientation(
                    upright ? ActivityInfo.SCREEN_ORIENTATION_SENSOR : ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
                )
        );
    }

    private boolean isPowerSaveMode() {
        PowerManager pm = (PowerManager) getContext().getSystemService(Context.POWER_SERVICE);
        return pm != null && pm.isPowerSaveMode();
    }

    /**
     * Opens the way the player last played, from the native save backup
     * (src/nativesave.ts keeps flagcatch.settings in Capacitor Preferences).
     */
    private boolean readUprightFromSave() {
        SharedPreferences prefs = getContext().getSharedPreferences("CapacitorStorage", Context.MODE_PRIVATE);
        String json = prefs.getString("flagcatch.settings", null);
        if (json == null || json.isEmpty()) {
            return false;
        }
        try {
            return new JSONObject(json).optBoolean("dsMode", false);
        } catch (Exception e) {
            return false;
        }
    }
}
