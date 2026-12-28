package com.loyalty.owner;

import android.Manifest;
import android.app.Activity;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.media.AudioAttributes;
import android.media.MediaScannerConnection;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.provider.Settings;
import android.telephony.SmsManager;
import android.util.Base64;

import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;

import org.apache.cordova.CallbackContext;
import org.apache.cordova.CordovaPlugin;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;

public class ChabzNativeBridge extends CordovaPlugin {
    private static final String CHANNEL_ID = "loyalty_scans_high";
    private static final int REQ_STARTUP = 9001;
    private static final int REQ_NOTIFICATIONS = 9002;
    private static final int REQ_SMS = 9003;
    private static final int REQ_STORAGE = 9004;
    private static final AtomicInteger SMS_SEQ = new AtomicInteger(1);

    private CallbackContext pendingPermissionCallback;
    private int activeRequestCode = 0;

    @Override
    protected void pluginInitialize() {
        ensureNotificationChannel();
    }

    @Override
    public boolean execute(String action, JSONArray args, CallbackContext callbackContext) throws JSONException {
        switch (action) {
            case "getPermissionStatus":
                callbackContext.success(buildPermissionStatus());
                return true;
            case "requestStartupPermissions":
                requestStartupPermissions(callbackContext);
                return true;
            case "requestPermission":
                requestSinglePermission(args.optString(0, ""), callbackContext);
                return true;
            case "openAppSettings":
                openAppSettings(callbackContext);
                return true;
            case "showNotification":
                showNotification(
                        args.optString(0, "Chabz Loyalty"),
                        args.optString(1, ""),
                        args.optInt(2, (int) (System.currentTimeMillis() % 100000)),
                        callbackContext
                );
                return true;
            case "saveFile":
                final String saveBase64 = args.optString(0, "");
                final String saveName = args.optString(1, "loyalty-poster.png");
                final String saveMime = args.optString(2, "image/png");
                final String saveFolder = args.optString(3, "ChabzLoyalty");
                cordova.getThreadPool().execute(() -> saveFile(saveBase64, saveName, saveMime, saveFolder, callbackContext));
                return true;
            case "shareFile":
                final String shareBase64 = args.optString(0, "");
                final String shareName = args.optString(1, "loyalty-poster.png");
                final String shareMime = args.optString(2, "image/png");
                final String shareTitle = args.optString(3, "Share QR Poster");
                cordova.getThreadPool().execute(() -> shareFile(shareBase64, shareName, shareMime, shareTitle, callbackContext));
                return true;
            case "sendSms":
                final String phone = args.optString(0, "");
                final String message = args.optString(1, "");
                sendSms(phone, message, callbackContext);
                return true;
            default:
                return false;
        }
    }

    private Context getAppContext() {
        return cordova.getActivity().getApplicationContext();
    }

    private boolean isGranted(String permission) {
        return ContextCompat.checkSelfPermission(getAppContext(), permission) == PackageManager.PERMISSION_GRANTED;
    }

    private JSONObject buildPermissionStatus() throws JSONException {
        JSONObject obj = new JSONObject();
        boolean notifGranted = Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU
                || isGranted(Manifest.permission.POST_NOTIFICATIONS);
        boolean smsGranted = isGranted(Manifest.permission.SEND_SMS);
        boolean storageGranted = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
                || isGranted(Manifest.permission.WRITE_EXTERNAL_STORAGE);

        obj.put("notifications", notifGranted);
        obj.put("sms", smsGranted);
        obj.put("storage", storageGranted);
        obj.put("androidSdk", Build.VERSION.SDK_INT);
        obj.put("usesMediaStore", Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q);
        return obj;
    }

    private void requestStartupPermissions(CallbackContext callbackContext) throws JSONException {
        List<String> needed = new ArrayList<>();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                && !isGranted(Manifest.permission.POST_NOTIFICATIONS)) {
            needed.add(Manifest.permission.POST_NOTIFICATIONS);
        }
        if (!isGranted(Manifest.permission.SEND_SMS)) {
            needed.add(Manifest.permission.SEND_SMS);
        }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q
                && !isGranted(Manifest.permission.WRITE_EXTERNAL_STORAGE)) {
            needed.add(Manifest.permission.WRITE_EXTERNAL_STORAGE);
        }

        if (needed.isEmpty()) {
            callbackContext.success(buildPermissionStatus());
            return;
        }

        if (pendingPermissionCallback != null) {
            pendingPermissionCallback.error("Permission request already in progress.");
        }
        pendingPermissionCallback = callbackContext;
        activeRequestCode = REQ_STARTUP;
        cordova.requestPermissions(this, REQ_STARTUP, needed.toArray(new String[0]));
    }

    private void requestSinglePermission(String kind, CallbackContext callbackContext) throws JSONException {
        List<String> needed = new ArrayList<>();
        int reqCode = REQ_STARTUP;

        if ("notifications".equals(kind)) {
            reqCode = REQ_NOTIFICATIONS;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                    && !isGranted(Manifest.permission.POST_NOTIFICATIONS)) {
                needed.add(Manifest.permission.POST_NOTIFICATIONS);
            }
        } else if ("sms".equals(kind)) {
            reqCode = REQ_SMS;
            if (!isGranted(Manifest.permission.SEND_SMS)) {
                needed.add(Manifest.permission.SEND_SMS);
            }
        } else if ("storage".equals(kind)) {
            reqCode = REQ_STORAGE;
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q
                    && !isGranted(Manifest.permission.WRITE_EXTERNAL_STORAGE)) {
                needed.add(Manifest.permission.WRITE_EXTERNAL_STORAGE);
            }
        }

        if (needed.isEmpty()) {
            callbackContext.success(buildPermissionStatus());
            return;
        }

        if (pendingPermissionCallback != null) {
            pendingPermissionCallback.error("Permission request already in progress.");
        }
        pendingPermissionCallback = callbackContext;
        activeRequestCode = reqCode;
        cordova.requestPermissions(this, reqCode, needed.toArray(new String[0]));
    }

    @Override
    public void onRequestPermissionResult(int requestCode, String[] permissions, int[] grantResults) throws JSONException {
        if (requestCode == activeRequestCode && pendingPermissionCallback != null) {
            CallbackContext cb = pendingPermissionCallback;
            pendingPermissionCallback = null;
            activeRequestCode = 0;
            cb.success(buildPermissionStatus());
        }
    }

    private void openAppSettings(CallbackContext callbackContext) {
        try {
            Activity activity = cordova.getActivity();
            Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
            Uri uri = Uri.fromParts("package", activity.getPackageName(), null);
            intent.setData(uri);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            activity.startActivity(intent);
            callbackContext.success();
        } catch (Exception e) {
            callbackContext.error(e.getMessage());
        }
    }

    private void ensureNotificationChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager manager = (NotificationManager) getAppContext().getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;

        NotificationChannel existing = manager.getNotificationChannel(CHANNEL_ID);
        if (existing != null) return;

        NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "Customer Stamp Requests",
                NotificationManager.IMPORTANCE_HIGH
        );
        channel.setDescription("Alerts when a customer scans your counter QR code.");
        channel.enableLights(true);
        channel.setLightColor(Color.parseColor("#38BDF8"));
        channel.enableVibration(true);
        channel.setVibrationPattern(new long[]{0, 220, 100, 220});

        Uri soundUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
        AudioAttributes attrs = new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build();
        channel.setSound(soundUri, attrs);
        manager.createNotificationChannel(channel);
    }

    private void showNotification(String title, String body, int notifId, CallbackContext callbackContext) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                    && !isGranted(Manifest.permission.POST_NOTIFICATIONS)) {
                JSONObject res = new JSONObject();
                res.put("ok", false);
                res.put("error", "Notification permission not granted");
                callbackContext.success(res);
                return;
            }

            ensureNotificationChannel();
            Context ctx = getAppContext();
            Intent launchIntent = ctx.getPackageManager().getLaunchIntentForPackage(ctx.getPackageName());
            PendingIntent pendingIntent = null;
            if (launchIntent != null) {
                launchIntent.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
                int flags = PendingIntent.FLAG_UPDATE_CURRENT;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    flags |= PendingIntent.FLAG_IMMUTABLE;
                }
                pendingIntent = PendingIntent.getActivity(ctx, notifId, launchIntent, flags);
            }

            int smallIconId = ctx.getResources().getIdentifier("ic_stat_loyalty", "drawable", ctx.getPackageName());
            if (smallIconId == 0) {
                smallIconId = ctx.getApplicationInfo().icon;
            }

            NotificationCompat.Builder builder = new NotificationCompat.Builder(ctx, CHANNEL_ID)
                    .setSmallIcon(smallIconId)
                    .setColor(Color.parseColor("#0B5CAD"))
                    .setContentTitle(title)
                    .setContentText(body)
                    .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
                    .setPriority(NotificationCompat.PRIORITY_HIGH)
                    .setCategory(NotificationCompat.CATEGORY_MESSAGE)
                    .setAutoCancel(true)
                    .setVibrate(new long[]{0, 220, 100, 220})
                    .setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION));

            if (pendingIntent != null) {
                builder.setContentIntent(pendingIntent);
            }

            NotificationManager manager = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager != null) {
                manager.notify(notifId, builder.build());
            }

            JSONObject res = new JSONObject();
            res.put("ok", true);
            callbackContext.success(res);
        } catch (Exception e) {
            callbackContext.error(e.getMessage());
        }
    }

    private void saveFile(String base64Data, String rawFilename, String mimeType, String folder, CallbackContext callbackContext) {
        try {
            if (base64Data == null || base64Data.isEmpty()) {
                throw new IOException("No file data provided.");
            }
            String cleanBase64 = base64Data.contains(",") ? base64Data.substring(base64Data.indexOf(',') + 1) : base64Data;
            byte[] bytes = Base64.decode(cleanBase64, Base64.DEFAULT);
            String filename = rawFilename.replaceAll("[^a-zA-Z0-9._-]", "_");
            String safeFolder = folder.replaceAll("[^a-zA-Z0-9_-]", "");
            if (safeFolder.isEmpty()) safeFolder = "ChabzLoyalty";
            boolean isImage = mimeType.startsWith("image/");

            Context ctx = getAppContext();
            String displayPath;

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentResolver resolver = ctx.getContentResolver();
                ContentValues values = new ContentValues();
                values.put(MediaStore.MediaColumns.DISPLAY_NAME, filename);
                values.put(MediaStore.MediaColumns.MIME_TYPE, mimeType);
                values.put(MediaStore.MediaColumns.IS_PENDING, 1);

                Uri collection;
                String relPath;
                if (isImage) {
                    collection = MediaStore.Images.Media.EXTERNAL_CONTENT_URI;
                    relPath = Environment.DIRECTORY_PICTURES + "/" + safeFolder;
                } else {
                    collection = MediaStore.Downloads.EXTERNAL_CONTENT_URI;
                    relPath = Environment.DIRECTORY_DOWNLOADS + "/" + safeFolder;
                }
                values.put(MediaStore.MediaColumns.RELATIVE_PATH, relPath);

                Uri itemUri = resolver.insert(collection, values);
                if (itemUri == null) {
                    throw new IOException("Could not create destination file in MediaStore.");
                }

                try (OutputStream out = resolver.openOutputStream(itemUri)) {
                    if (out == null) throw new IOException("Could not open output stream.");
                    out.write(bytes);
                    out.flush();
                }

                ContentValues done = new ContentValues();
                done.put(MediaStore.MediaColumns.IS_PENDING, 0);
                resolver.update(itemUri, done, null, null);
                displayPath = (isImage ? "Gallery / Pictures/" : "Files / Download/") + safeFolder + "/" + filename;
            } else {
                if (!isGranted(Manifest.permission.WRITE_EXTERNAL_STORAGE)) {
                    JSONObject denied = new JSONObject();
                    denied.put("ok", false);
                    denied.put("needsPermission", true);
                    denied.put("error", "Storage permission is required on Android 9 and older.");
                    callbackContext.success(denied);
                    return;
                }
                File baseDir = Environment.getExternalStoragePublicDirectory(
                        isImage ? Environment.DIRECTORY_PICTURES : Environment.DIRECTORY_DOWNLOADS
                );
                File targetDir = new File(baseDir, safeFolder);
                if (!targetDir.exists() && !targetDir.mkdirs()) {
                    throw new IOException("Could not create folder: " + targetDir.getAbsolutePath());
                }
                File outFile = new File(targetDir, filename);
                try (FileOutputStream fos = new FileOutputStream(outFile)) {
                    fos.write(bytes);
                    fos.flush();
                }
                MediaScannerConnection.scanFile(ctx, new String[]{outFile.getAbsolutePath()}, new String[]{mimeType}, null);
                displayPath = (isImage ? "Gallery / Pictures/" : "Files / Download/") + safeFolder + "/" + filename;
            }

            JSONObject res = new JSONObject();
            res.put("ok", true);
            res.put("displayPath", displayPath);
            callbackContext.success(res);
        } catch (Exception e) {
            try {
                JSONObject err = new JSONObject();
                err.put("ok", false);
                err.put("error", e.getMessage() != null ? e.getMessage() : "Failed to save file.");
                callbackContext.success(err);
            } catch (JSONException je) {
                callbackContext.error(e.getMessage());
            }
        }
    }

    private void shareFile(String base64Data, String rawFilename, String mimeType, String title, CallbackContext callbackContext) {
        try {
            if (base64Data == null || base64Data.isEmpty()) {
                throw new IOException("No file data provided.");
            }
            String cleanBase64 = base64Data.contains(",") ? base64Data.substring(base64Data.indexOf(',') + 1) : base64Data;
            byte[] bytes = Base64.decode(cleanBase64, Base64.DEFAULT);
            String filename = rawFilename.replaceAll("[^a-zA-Z0-9._-]", "_");

            Context ctx = getAppContext();
            File sharedDir = new File(ctx.getCacheDir(), "shared");
            if (!sharedDir.exists()) sharedDir.mkdirs();
            File outFile = new File(sharedDir, filename);
            try (FileOutputStream fos = new FileOutputStream(outFile)) {
                fos.write(bytes);
                fos.flush();
            }

            Uri contentUri = FileProvider.getUriForFile(ctx, ctx.getPackageName() + ".chabzfileprovider", outFile);
            Intent shareIntent = new Intent(Intent.ACTION_SEND);
            shareIntent.setType(mimeType);
            shareIntent.putExtra(Intent.EXTRA_STREAM, contentUri);
            shareIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

            Intent chooser = Intent.createChooser(shareIntent, title);
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(chooser);

            JSONObject res = new JSONObject();
            res.put("ok", true);
            callbackContext.success(res);
        } catch (Exception e) {
            callbackContext.error(e.getMessage() != null ? e.getMessage() : "Failed to share file.");
        }
    }

    private SmsManager getSmsManager(Context ctx) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            SmsManager mgr = ctx.getSystemService(SmsManager.class);
            if (mgr != null) return mgr;
        }
        return SmsManager.getDefault();
    }

    private void sendSms(String phone, String message, CallbackContext callbackContext) {
        try {
            if (!isGranted(Manifest.permission.SEND_SMS)) {
                JSONObject denied = new JSONObject();
                denied.put("ok", false);
                denied.put("needsPermission", true);
                denied.put("error", "SMS permission is not granted.");
                callbackContext.success(denied);
                return;
            }

            String cleanPhone = phone.replaceAll("[^0-9+]", "");
            if (cleanPhone.isEmpty() || message == null || message.trim().isEmpty()) {
                JSONObject bad = new JSONObject();
                bad.put("ok", false);
                bad.put("error", "Invalid phone number or empty message.");
                callbackContext.success(bad);
                return;
            }

            Context ctx = getAppContext();
            SmsManager smsManager = getSmsManager(ctx);
            if (smsManager == null) {
                JSONObject err = new JSONObject();
                err.put("ok", false);
                err.put("error", "No SMS service available on this device.");
                callbackContext.success(err);
                return;
            }

            ArrayList<String> parts = smsManager.divideMessage(message);
            int totalParts = Math.max(1, parts.size());
            int seq = SMS_SEQ.getAndIncrement();
            String sentAction = ctx.getPackageName() + ".SMS_SENT_" + seq;

            AtomicBoolean finished = new AtomicBoolean(false);
            AtomicInteger remaining = new AtomicInteger(totalParts);
            Handler handler = new Handler(Looper.getMainLooper());

            BroadcastReceiver receiver = new BroadcastReceiver() {
                @Override
                public void onReceive(Context context, Intent intent) {
                    int code = getResultCode();
                    if (code != Activity.RESULT_OK) {
                        if (finished.compareAndSet(false, true)) {
                            safeUnregister(ctx, this);
                            String reason = smsErrorLabel(code);
                            resolveSms(callbackContext, false, reason);
                        }
                        return;
                    }
                    if (remaining.decrementAndGet() <= 0) {
                        if (finished.compareAndSet(false, true)) {
                            safeUnregister(ctx, this);
                            resolveSms(callbackContext, true, null);
                        }
                    }
                }
            };

            IntentFilter filter = new IntentFilter(sentAction);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                ctx.registerReceiver(receiver, filter, Context.RECEIVER_NOT_EXPORTED);
            } else {
                ctx.registerReceiver(receiver, filter);
            }

            handler.postDelayed(() -> {
                if (finished.compareAndSet(false, true)) {
                    safeUnregister(ctx, receiver);
                    resolveSms(callbackContext, false, "Timed out waiting for carrier confirmation.");
                }
            }, 15000);

            int piFlags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                piFlags |= PendingIntent.FLAG_IMMUTABLE;
            }

            if (parts.size() > 1) {
                ArrayList<PendingIntent> sentIntents = new ArrayList<>();
                for (int i = 0; i < parts.size(); i++) {
                    Intent si = new Intent(sentAction);
                    si.setPackage(ctx.getPackageName());
                    sentIntents.add(PendingIntent.getBroadcast(ctx, seq * 100 + i, si, piFlags));
                }
                smsManager.sendMultipartTextMessage(cleanPhone, null, parts, sentIntents, null);
            } else {
                Intent si = new Intent(sentAction);
                si.setPackage(ctx.getPackageName());
                PendingIntent sentPi = PendingIntent.getBroadcast(ctx, seq * 100, si, piFlags);
                smsManager.sendTextMessage(cleanPhone, null, message, sentPi, null);
            }
        } catch (Exception e) {
            resolveSms(callbackContext, false, e.getMessage() != null ? e.getMessage() : "Could not send SMS.");
        }
    }

    private void safeUnregister(Context ctx, BroadcastReceiver receiver) {
        try {
            ctx.unregisterReceiver(receiver);
        } catch (Exception ignored) {
        }
    }

    private void resolveSms(CallbackContext cb, boolean ok, String error) {
        try {
            JSONObject obj = new JSONObject();
            obj.put("ok", ok);
            if (error != null) obj.put("error", error);
            cb.success(obj);
        } catch (JSONException je) {
            cb.error(error != null ? error : "SMS error");
        }
    }

    private String smsErrorLabel(int resultCode) {
        switch (resultCode) {
            case SmsManager.RESULT_ERROR_NO_SERVICE:
                return "No cellular service. Check SIM signal.";
            case SmsManager.RESULT_ERROR_RADIO_OFF:
                return "Airplane mode is on or cellular radio is off.";
            case SmsManager.RESULT_ERROR_NULL_PDU:
                return "Carrier rejected SMS format.";
            case SmsManager.RESULT_ERROR_GENERIC_FAILURE:
            default:
                return "SMS failed to send. Check SIM load or SMS promo.";
        }
    }
}
