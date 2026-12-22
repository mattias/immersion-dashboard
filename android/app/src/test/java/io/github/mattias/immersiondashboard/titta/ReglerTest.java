package io.github.mattias.immersiondashboard.titta;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;

public class ReglerTest {
    @Test public void readsEachApp() {
        Regler.Info y = Regler.info(Regler.YOUTUBE, "【初見】ゼルダ", "ホロライブ", null, null);
        assertEquals("youtube", y.sajt);
        assertEquals("【初見】ゼルダ", y.id);
        assertEquals("ホロライブ", y.serie);
        Regler.Info t = Regler.info(Regler.TWITCH, "fps_shaka", null, null, null);
        assertEquals("fps_shaka", t.id);
        assertEquals("fps_shaka", t.kanal);
        Regler.Info m = Regler.info(Regler.YTMUSIC, "夜に駆ける", "YOASOBI", "THE BOOK", null);
        assertEquals("ytmusic", m.sajt);
        assertEquals("YOASOBI", m.kanal);
        assertEquals(Boolean.TRUE, Regler.auto(m));
        assertNull(Regler.auto(Regler.info(Regler.YTMUSIC, "Idol", "YOASOBI", null, null)));
        assertNull(Regler.info("com.spotify.music", "x", "y", null, null));
        assertNull(Regler.info(Regler.YOUTUBE, " ", "y", null, null));
    }

    @Test public void japaneseByScriptOrChoice() throws Exception {
        assertTrue(Regler.harJapanska("かな"));
        assertTrue(Regler.harJapanska("漢字"));
        assertTrue(Regler.harJapanska("ｶﾀｶﾅ"));
        assertFalse(Regler.harJapanska("Me at the zoo"));
        JSONObject poster = new JSONObject(), val = new JSONObject();
        JSONObject p = Regler.lagg(poster, "2026-11-03", Regler.info(Regler.TWITCH, "fps_shaka", null, null, null), 10, 10);
        assertNull(Regler.arJapansk(p, val));
        val.put("twitch:fps_shaka", true);
        assertTrue(Regler.arJapansk(p, val));
        // Netflix titles are in the app's language, so they never count by themselves.
        Regler.Info n = Regler.info(Regler.NETFLIX, "エピソード１", "シ﻿ー﻿ズ﻿ン1-1: エピソード１", null, null);
        assertEquals("シーズン1-1: エピソード１", n.serie);
        assertNull(Regler.arJapansk(Regler.lagg(poster, "2026-11-03", n, 10, 10), val));
    }

    private static ShortsRakning.Text t(String s, int vanster, int topp, int botten) { return new ShortsRakning.Text(s, vanster, topp, botten); }

    @Test public void readsTheShortOnTheScreen() {
        // As YouTube gave them on a phone in Swedish.
        java.util.List<ShortsRakning.Text> s = java.util.Arrays.asList(t("Besök kanalen @creamsoda-log", 39, 1880, 1958), t("@creamsoda-log", 137, 1880, 1958),
            t("Prenumerera på @creamsoda-log.", 417, 1880, 1958), t("【超カンタン】日記が続かない人は絶対見て #手帳", 39, 1978, 2022), t("3:03 PM · しゃろう", 475, 2047, 2106));
        Regler.Info i = ShortsRakning.info(s);
        assertEquals("@creamsoda-log", i.kanal);
        assertEquals("【超カンタン】日記が続かない人は絶対見て #手帳", i.titel);
        assertTrue(i.kort);
        // A verified channel with a shop button above it, and a phone in Japanese.
        Regler.Info v = ShortsRakning.info(java.util.Arrays.asList(t("Merchbutik", 39, 1803, 1881), t("Besök kanalen @HarryMack.", 39, 1901, 1979), t("@HarryMack, officiell artistkanal", 137, 1901, 1979), t("Mack Takin Flight", 39, 1999, 2043)));
        assertEquals("@HarryMack", v.kanal);
        assertEquals("Mack Takin Flight", v.titel);
        assertEquals("@neko.log", ShortsRakning.info(java.util.Arrays.asList(t("@neko.logのチャンネル", 39, 0, 78), t("@neko.log", 137, 0, 78), t("ねこ", 39, 98, 140))).kanal);
        assertNull(ShortsRakning.info(java.util.Arrays.asList(t("Sök", 856, 171, 269), t("Hem", 0, 2170, 2287))));
    }

    @Test public void aShortNeedsKanaInItsTitle() {
        assertEquals(Boolean.TRUE, Regler.auto(Regler.kort("日記が続かない人", "@log")));
        assertNull(Regler.auto(Regler.kort("我的日常生活", "@log")));
        assertNull(Regler.auto(Regler.kort("How to say ありがとう in Japanese", "@log")));
        assertNull(Regler.auto(Regler.kort("My day #ありがとう", "@log")));
    }

    @Test public void countsShortsWhileTheyPlay() {
        ShortsRakning r = new ShortsRakning();
        Regler.Info a = Regler.kort("ねこ", "@a"), b = Regler.kort("いぬ", "@b");
        assertEquals(0, r.steg(1000, a, "0 min 0 s av 0 min 42 s"), 0);
        assertEquals(3, r.steg(4000, a, "0 min 3 s av 0 min 42 s"), 0);
        // Asked again within the same second, then the comments cover the title.
        assertEquals(0, r.steg(4300, a, "0 min 3 s av 0 min 42 s"), 0);
        assertEquals(3, r.steg(7000, null, "0 min 6 s av 0 min 42 s"), 0);
        // Paused for a while, then playing again.
        assertEquals(0, r.steg(10000, a, "0 min 6 s av 0 min 42 s"), 0);
        assertEquals(0, r.steg(40000, a, "0 min 6 s av 0 min 42 s"), 0);
        assertEquals(3, r.steg(43000, a, "0 min 9 s av 0 min 42 s"), 0);
        // Swiped to the next one: the time until then belongs to the first.
        assertEquals(1, r.steg(44000, b, "0 min 0 s av 0 min 15 s"), 0);
        assertEquals("いぬ", r.nu.titel);
        assertEquals(2, r.steg(46000, null, null), 0);
        assertEquals(0, r.steg(90000, null, null), 0);
    }

    @Test public void uploadsShortsWithTheirMark() throws Exception {
        JSONObject poster = new JSONObject();
        Regler.lagg(poster, "2026-12-22", Regler.kort("ねこ", "@a"), 15, 15);
        assertTrue(Regler.slaIhop(null, poster, new JSONObject(), "x").getJSONArray("entries").getJSONObject(0).getBoolean("short"));
    }

    @Test public void uploadsOnlyJapaneseInTheWebFormat() throws Exception {
        JSONObject poster = new JSONObject(), val = new JSONObject();
        Regler.Info ja = Regler.info(Regler.YOUTUBE, "ゆっくり実況", "チャンネル", null, null);
        Regler.lagg(poster, "2026-11-03", ja, 100, 60);
        Regler.lagg(poster, "2026-11-03", ja, 20.04, 0);
        Regler.lagg(poster, "2026-11-03", Regler.info(Regler.YOUTUBE, "Me at the zoo", "jawed", null, null), 50, 50);
        // An older copy in Drive with fewer seconds is replaced; one from another day is kept.
        JSONObject fil = new JSONObject().put("entries", new JSONArray()
            .put(new JSONObject().put("date", "2026-11-03").put("site", "youtube").put("id", "ゆっくり実況").put("seconds", 5))
            .put(new JSONObject().put("date", "2026-09-01").put("site", "twitch").put("id", "x").put("seconds", 5)));
        JSONObject ut = Regler.slaIhop(fil, poster, val, "2026-11-03T12:00:00.000Z");
        assertEquals("immersion-phone", ut.getString("app"));
        JSONArray e = ut.getJSONArray("entries");
        assertEquals(2, e.length());
        JSONObject p = e.getJSONObject(1);
        assertEquals("2026-11-03", p.getString("date"));
        assertEquals("チャンネル", p.getString("series"));
        assertEquals(120.0, p.getDouble("seconds"), 0);
        assertEquals(60.0, p.getDouble("active"), 0);
        assertEquals(0, p.getInt("chars"));
        // Marking the channel as not Japanese takes its entries out of Drive.
        val.put("youtube:チャンネル", false);
        assertEquals(1, Regler.slaIhop(ut, poster, val, "x").getJSONArray("entries").length());
    }

    @Test public void countsTodaysJapaneseMinutes() throws Exception {
        JSONObject poster = new JSONObject(), val = new JSONObject();
        Regler.lagg(poster, "2026-12-22", Regler.info(Regler.YOUTUBE, "猫", "a", null, null), 50, 50);
        Regler.lagg(poster, "2026-12-22", Regler.info(Regler.YOUTUBE, "犬", "b", null, null), 70, 70);
        Regler.lagg(poster, "2026-12-22", Regler.info(Regler.YOUTUBE, "Cats", "c", null, null), 600, 600);
        Regler.lagg(poster, "2026-12-21", Regler.info(Regler.YOUTUBE, "鳥", "a", null, null), 600, 600);
        assertEquals(2, Regler.minuterIdag(poster, val, "2026-12-22"));
        val.put("youtube:c", true);
        assertEquals(12, Regler.minuterIdag(poster, val, "2026-12-22"));
    }

    @Test public void keepsUnmarkedEntriesForAMonth() throws Exception {
        JSONObject poster = new JSONObject(), val = new JSONObject();
        Regler.Info en = Regler.info(Regler.TWITCH, "someone", null, null, null), ja = Regler.info(Regler.YOUTUBE, "日本語", "c", null, null);
        Regler.lagg(poster, "2026-10-01", en, 10, 0);
        Regler.lagg(poster, "2026-10-20", en, 10, 0);
        Regler.lagg(poster, "2026-10-01", ja, 10, 0);
        Regler.rensa(poster, val, "2026-11-03");
        assertEquals(2, poster.length());
        assertTrue(poster.has("2026-10-01|youtube|日本語"));
    }
}
