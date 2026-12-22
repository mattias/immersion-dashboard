package io.github.mattias.immersiondashboard.titta;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.DownloadManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.IntentSender;
import android.content.pm.PackageManager;
import android.graphics.Typeface;
import android.content.res.ColorStateList;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.View;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import com.google.android.gms.auth.api.identity.AuthorizationResult;
import com.google.android.gms.auth.api.identity.Identity;

import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Collections;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Executors;

/** Settings for watching on the phone: notification access, Google Drive, and which channels count as Japanese. */
public class TittaAktivitet extends Activity {
    private static final int GOOGLE = 1, TILLSTAND = 3;
    private LinearLayout lista;
    private long nedladdning = -1;
    private final BroadcastReceiver klar = new BroadcastReceiver() {
        @Override public void onReceive(Context c, Intent i) {
            long id = i.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -2);
            if (id != nedladdning) return;
            nedladdning = -1;
            Uppdatering.installera(TittaAktivitet.this, id);
            rita();
        }
    };

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        if (getActionBar() != null) {
            getActionBar().setBackgroundDrawable(new ColorDrawable(SIDA));
            getActionBar().setElevation(0);
        }
        getWindow().getDecorView().setBackgroundColor(SIDA);
        lista = new LinearLayout(this);
        lista.setOrientation(LinearLayout.VERTICAL);
        int p = dp(16);
        lista.setPadding(p, p, p, p);
        ScrollView s = new ScrollView(this);
        s.setFitsSystemWindows(true);
        s.setBackgroundColor(SIDA);
        s.addView(lista);
        setContentView(s);
        // For the notification when an update of the app is out.
        if (Build.VERSION.SDK_INT >= 33) requestPermissions(new String[] { "android.permission.POST_NOTIFICATIONS" }, 2);
        IntentFilter f = new IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE);
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(klar, f, Context.RECEIVER_EXPORTED);
        else registerReceiver(klar, f);
    }

    @Override protected void onDestroy() {
        unregisterReceiver(klar);
        super.onDestroy();
    }

    @Override protected void onResume() {
        super.onResume();
        Uppdatering.kolla(this, () -> runOnUiThread(this::rita));
        rita();
        // Already allowed: keep the schedule, and bring the upload up to date when the screen is opened.
        LyssnaJobb.planera(this);
        if (Lyssna.installerad(this) && Lyssna.tillat(this)) laddaLyssna();
        if (Logg.av(this).drive.optBoolean("osynkat") && Logg.av(this).drive.optLong("senast") > 0) ladda();
    }

    private int dp(int x) { return Math.round(x * getResources().getDisplayMetrics().density); }

    // The dashboard's colours.
    private static final int SIDA = 0xFF0B1020, KORT = 0xFF161D31, KANT = 0x33D6DEFF, GULD = 0xFFDCC08A, TEXT = 0xFFEEF1F8, DOV = 0xFF9AA3B8, OK = 0xFF7FD4B0, FEL = 0xFFF0A08F;
    private LinearLayout kort;
    private boolean visaAlla, visaRapport;

    /** A heading, and under it the card that the following texts and buttons go into. */
    private void rubrik(String t) {
        TextView v = new TextView(this);
        v.setText(t);
        v.setTextSize(15);
        v.setTextColor(GULD);
        v.setTypeface(Typeface.DEFAULT_BOLD);
        v.setPadding(dp(4), dp(18), 0, dp(8));
        lista.addView(v);
        nyttKort();
    }

    private void nyttKort() {
        kort = new LinearLayout(this);
        kort.setOrientation(LinearLayout.VERTICAL);
        kort.setPadding(dp(16), dp(10), dp(16), dp(10));
        GradientDrawable g = new GradientDrawable();
        g.setColor(KORT);
        g.setCornerRadius(dp(14));
        g.setStroke(dp(1), KANT);
        kort.setBackground(g);
        lista.addView(kort);
    }

    private TextView text(CharSequence t, float storlek, int farg) {
        TextView v = new TextView(this);
        v.setText(t);
        v.setTextSize(storlek);
        v.setTextColor(farg);
        v.setPadding(0, dp(4), 0, dp(4));
        kort.addView(v);
        return v;
    }

    private void knapp(String t, View.OnClickListener l) {
        Button k = new Button(this);
        k.setText(t);
        k.setAllCaps(false);
        k.setOnClickListener(l);
        k.setTextColor(TEXT);
        k.setStateListAnimator(null);
        GradientDrawable g = new GradientDrawable();
        g.setColor(0x26DCC08A);
        g.setCornerRadius(dp(24));
        g.setStroke(dp(1), 0x73DEBE78);
        k.setBackground(new RippleDrawable(ColorStateList.valueOf(0x40DCC08A), g, null));
        LinearLayout.LayoutParams m = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(46));
        m.setMargins(0, dp(8), 0, dp(6));
        kort.addView(k, m);
    }

    private boolean harAtkomst() {
        String s = Settings.Secure.getString(getContentResolver(), "enabled_notification_listeners");
        return s != null && s.contains(new ComponentName(this, TittaTjanst.class).flattenToString());
    }

    /** In English, like the rest of the screen, whatever language the phone has. */
    private static String sedan(long t) {
        long min = (System.currentTimeMillis() - t) / 60_000;
        return min < 1 ? "just now" : min < 60 ? min + " min ago" : min < 48 * 60 ? min / 60 + " h ago" : min / (24 * 60) + " days ago";
    }

    private void rita() {
        lista.removeAllViews();
        Logg l = Logg.av(this);
        String[] ny = Uppdatering.vantar(this);
        if (ny != null) {
            rubrik("Update available: " + ny[0]);
            if (nedladdning >= 0) text("Downloading… Android asks you to install it when it's done.", 14, TEXT);
            else {
                text("You have " + Uppdatering.version(this) + ". If Android asks, allow installing apps from Immersion Dashboard.", 14, TEXT);
                knapp("Update now", v -> { nedladdning = Uppdatering.ladda(this, ny[0], ny[1]); rita(); });
            }
        }
        long senast = l.drive.optLong("senast");
        String fel = l.drive.optString("fel");
        // A successful upload is the proof of a connection; an error after it means it no longer works.
        boolean atkomst = harAtkomst(), ansluten = senast > 0 && fel.isEmpty();

        rubrik("Japanese video on this phone");
        if (atkomst) {
            JSONObject[] k = l.kopia();
            long min = Regler.minuterIdag(k[0], k[1], Logg.idag());
            text(min == 0 && Regler.nagotIdag(k[0], k[1], Logg.idag()) ? "Under a minute today" : min + " min today", 28, TEXT);
            text("Counted while YouTube, YouTube Music, Netflix or Twitch plays.", 13, DOV);
        } else {
            text("Allow notification access", 17, TEXT);
            text("Android needs it to let this app see what other apps play. Your notifications are not read.", 14, DOV);
            knapp("Allow notification access", v -> startActivity(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)));
            if (Build.VERSION.SDK_INT >= 33) {
                text("Is the switch greyed out? Open App info, tap ⋮, choose Allow restricted settings and try again.", 13, DOV);
                knapp("Open App info", v -> startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName()))));
            }
        }

        rubrik("Google Drive");
        if (ansluten) {
            text("✓ Uploaded " + sedan(senast), 14, OK);
            text("Happens by itself after you watch or listen, so a sync on the computer is enough.", 13, DOV);
            knapp("Upload now", v -> { ladda(); if (Lyssna.installerad(this) && Lyssna.tillat(this)) laddaLyssna(); });
        } else {
            text(fel.isEmpty() ? "Connect once, and what this phone counts shows up in the dashboard at its next sync." : fel, 14, fel.isEmpty() ? DOV : FEL);
            if (senast > 0) text("Last upload " + sedan(senast), 13, DOV);
            knapp(senast > 0 ? "Connect again" : "Connect Google Drive", v -> anslut());
            if (senast > 0) knapp("Try the upload again", v -> ladda());
        }

        shorts();
        lyssna(l);

        // Shorts bring a new channel every few seconds, so channels under a minute are folded away.
        List<Rad> alla = rader(l), rader = new ArrayList<>();
        for (Rad r : alla) if (visaAlla || r.val != null || r.sek >= 60) rader.add(r);
        rubrik("Channels and shows, last 30 days");
        text("Japanese is recognised by kana or kanji in the title or channel. Netflix does not say, so choose there. Tap a row to change it.", 13, DOV);
        for (final Rad r : rader) {
            text(r.namn, 15, TEXT).setPadding(0, dp(12), 0, 0);
            text(r.text(), 13, r.ja() ? OK : DOV).setPadding(0, 0, 0, dp(8));
            for (int n = kort.getChildCount() - 2; n < kort.getChildCount(); n++) kort.getChildAt(n).setOnClickListener(x -> valj(r));
        }
        if (alla.isEmpty()) text("Nothing yet. Play something in one of the apps.", 14, TEXT);
        if (alla.size() > rader.size()) knapp("Show " + (alla.size() - rader.size()) + " more under a minute", v -> { visaAlla = true; rita(); });

        rubrik("Troubleshooting");
        if (!visaRapport) knapp("Show what the apps report", v -> { visaRapport = true; rita(); });
        else {
            JSONObject s = l.senaste;
            if (s.length() == 0) text("Nothing yet. Play something in one of the apps.", 13, DOV);
            for (Iterator<String> it = s.keys(); it.hasNext(); ) {
                String k = it.next();
                text(k + "\n" + s.optString(k), 12, TEXT).setTypeface(Typeface.MONOSPACE);
            }
        }
    }

    private void valj(Rad r) {
        new AlertDialog.Builder(this).setTitle(r.namn)
            .setSingleChoiceItems(new String[] { "Automatic", "Japanese", "Not Japanese" }, r.val == null ? 0 : r.val ? 1 : 2, (d, n) -> {
                Logg.av(this).valj(r.nyckel, n == 0 ? null : (Boolean) (n == 1));
                d.dismiss();
                rita();
            }).setNegativeButton("Cancel", null).show();
    }

    /** Shorts: optional, through Android's accessibility settings, since YouTube tells nothing about them otherwise. */
    private void shorts() {
        rubrik("YouTube Shorts (optional)");
        if (ShortsTjanst.pa(this)) {
            text("✓ On", 14, OK);
            text("Counts a Short when its title is Japanese. For a channel with other titles, choose Japanese in the list below.", 13, DOV);
            return;
        }
        text("YouTube does not tell other apps which Short is playing. With an accessibility service this app can read the title, channel and playing time on the screen, only in YouTube. What is not Japanese never leaves the phone.", 14, DOV);
        knapp("Open accessibility settings", v -> startActivity(new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)));
        text("Turn on 旅の記録 · YouTube Shorts there." + (Build.VERSION.SDK_INT >= 33 ? " Is it greyed out? Open App info, tap ⋮, choose Allow restricted settings and try again." : ""), 13, DOV);
        if (Build.VERSION.SDK_INT >= 33) knapp("Open App info", v -> startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName()))));
    }

    /** Listening Practice: optional. The dashboard reads its statistics once the user allows it, and uploads them like the rest. */
    private void lyssna(Logg l) {
        rubrik("Listening Practice (optional)");
        if (!Lyssna.installerad(this)) {
            text("Counts your Japanese listening in the Listening Practice app, version 0.11.0 or newer. It is not installed on this phone.", 14, DOV);
            return;
        }
        if (!Lyssna.tillat(this)) {
            text("The dashboard can count your Japanese listening there. Nothing is read until you allow it.", 14, DOV);
            knapp("Allow reading Listening Practice", v -> requestPermissions(new String[] { Lyssna.PERMISSION }, TILLSTAND));
            if (l.drive.optBoolean("lnekad")) {
                text("Android did not ask. If this app was installed before Listening Practice, uninstall and install this app again, then allow it.", 13, DOV);
            }
            return;
        }
        long senast = l.drive.optLong("lsenast");
        String fel = l.drive.optString("lfel");
        if (!fel.isEmpty()) text(fel, 14, FEL);
        else text(senast > 0 ? "✓ Uploaded " + sedan(senast) : "✓ Allowed", 14, OK);
        if (!fel.isEmpty()) knapp("Try again", v -> laddaLyssna());
    }

    @Override public void onRequestPermissionsResult(int kod, String[] rattigheter, int[] resultat) {
        super.onRequestPermissionsResult(kod, rattigheter, resultat);
        if (kod != TILLSTAND) return;
        boolean ja = resultat.length > 0 && resultat[0] == PackageManager.PERMISSION_GRANTED;
        Logg.av(this).sattDrive("lnekad", !ja);
        if (ja) laddaLyssna(); else rita();
    }

    private void laddaLyssna() {
        LyssnaJobb.planera(this);
        Executors.newSingleThreadExecutor().execute(() -> {
            Drive.laddaLyssna(getApplicationContext());
            runOnUiThread(this::rita);
        });
    }

    private static final class Rad {
        String nyckel, sajt, namn;
        Boolean val, auto;
        double sek;
        boolean ja() { return val != null ? val : Boolean.TRUE.equals(auto); }
        String text() {
            String hur = val != null ? (val ? "Japanese, your choice" : "Not Japanese, your choice") : ja() ? "Japanese" : "Not counted";
            return Regler.sajtNamn(sajt) + " · " + (sek < 60 ? Math.round(sek) + " s" : Math.round(sek / 60) + " min") + " · " + hur;
        }
    }

    private static List<Rad> rader(Logg l) {
        JSONObject[] k = l.kopia();
        Map<String, Rad> per = new LinkedHashMap<>();
        for (Iterator<String> it = k[0].keys(); it.hasNext(); ) {
            JSONObject p = k[0].optJSONObject(it.next());
            if (p == null || p.isNull("kanal")) continue;
            String n = Regler.valNyckel(p.optString("sajt"), p.optString("kanal"));
            Rad r = per.get(n);
            if (r == null) {
                r = new Rad();
                r.nyckel = n; r.sajt = p.optString("sajt"); r.namn = p.optString("kanal");
                r.val = k[1].has(n) ? k[1].optBoolean(n) : null;
                per.put(n, r);
            }
            r.sek += p.optDouble("sek");
            if (!p.isNull("auto")) r.auto = p.optBoolean("auto");
        }
        List<Rad> ut = new ArrayList<>(per.values());
        Collections.sort(ut, (a, b) -> Double.compare(b.sek, a.sek));
        return ut;
    }

    private void anslut() {
        Identity.getAuthorizationClient(this).authorize(Drive.begaran())
            .addOnSuccessListener(r -> {
                if (r.hasResolution()) {
                    PendingIntent pi = r.getPendingIntent();
                    try { startIntentSenderForResult(pi.getIntentSender(), GOOGLE, null, 0, 0, 0); }
                    catch (IntentSender.SendIntentException e) { Logg.av(this).sattDrive("fel", e.toString()); rita(); }
                } else ladda();
            })
            .addOnFailureListener(e -> { Logg.av(this).sattDrive("fel", "Google: " + e.getMessage()); rita(); });
    }

    @Override protected void onActivityResult(int kod, int resultat, Intent data) {
        super.onActivityResult(kod, resultat, data);
        if (kod != GOOGLE) return;
        try {
            AuthorizationResult r = Identity.getAuthorizationClient(this).getAuthorizationResultFromIntent(data);
            if (r.getAccessToken() != null) ladda();
        } catch (Exception e) {
            Logg.av(this).sattDrive("fel", "Google: " + e.getMessage());
            rita();
        }
    }

    private void ladda() {
        Logg.av(this).spara();
        Executors.newSingleThreadExecutor().execute(() -> {
            Drive.ladda(getApplicationContext(), true);
            runOnUiThread(this::rita);
        });
    }
}
