package cn.shiying.picker;

import android.app.Activity;
import android.graphics.Color;
import android.net.Uri;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import org.json.JSONArray;
import org.json.JSONException;
import java.io.*;
import java.net.URI;
import java.util.LinkedHashMap;

/** A separate browser with no native JS interface. Only image URLs return to the local UI. */
final class Comments {
    private static final int LIMIT = 100;
    private final Activity host;
    private final FrameLayout container;
    private final WebView home;
    private final String collector;
    private final LinkedHashMap<String,String> images = new LinkedHashMap<>();
    private WebView page;
    private LinearLayout panel;
    private Button review;
    private TextView hint;
    private String post;
    private boolean scrolled;
    private boolean running;
    private int attempts;
    private final Runnable scan = this::scanPage;

    Comments(Activity host, FrameLayout container, WebView home) {
        this.host = host;
        this.container = container;
        this.home = home;
        StringBuilder source = new StringBuilder();
        try (BufferedReader in = new BufferedReader(new InputStreamReader(host.getAssets().open("collect.js"),"UTF-8"))) {
            for (String line; (line=in.readLine())!=null;) source.append(line).append('\n');
        } catch (IOException e) { throw new IllegalStateException(e); }
        collector = source.toString();
    }

    private int dp(int n) { return Math.round(n * host.getResources().getDisplayMetrics().density); }

    private Button control(String label, View.OnClickListener click) {
        Button button = new Button(host);
        button.setText(label);
        button.setTextColor(Color.rgb(27,94,201));
        button.setBackgroundColor(Color.WHITE);
        button.setTextSize(15);
        button.setMinWidth(0);
        button.setMinimumWidth(0);
        button.setPadding(dp(8),0,dp(8),0);
        button.setOnClickListener(click);
        return button;
    }

    void open(String path) {
        if (!path.matches("(video|note)/[0-9]{15,21}")) return;
        if (page != null && path.equals(post)) {
            panel.setVisibility(View.VISIBLE);
            page.onResume();
            start();
            return;
        }
        destroy();
        post=path;
        panel=new LinearLayout(host);
        panel.setOrientation(LinearLayout.VERTICAL);
        panel.setBackgroundColor(Color.WHITE);
        LinearLayout top=new LinearLayout(host);
        top.setGravity(Gravity.CENTER_VERTICAL);
        top.addView(control("‹ 返回",v -> hide()));
        TextView title=new TextView(host);
        title.setText("抖音网页 · 评论区");
        title.setTextColor(Color.rgb(24,47,85));
        title.setGravity(Gravity.CENTER);
        title.setTextSize(16);
        top.addView(title,new LinearLayout.LayoutParams(0,dp(50),1));
        top.addView(control("刷新",v -> { scrolled=false;attempts=0;page.reload();start(); }));
        panel.addView(top);
        page=new WebView(host);
        WebSettings prefs=page.getSettings();
        prefs.setAllowFileAccess(false);
        prefs.setAllowContentAccess(false);
        prefs.setJavaScriptEnabled(true);
        prefs.setDomStorageEnabled(true);
        prefs.setMediaPlaybackRequiresUserGesture(true);
        prefs.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        prefs.setUseWideViewPort(true);
        prefs.setLoadWithOverviewMode(true);
        prefs.setBuiltInZoomControls(true);
        prefs.setDisplayZoomControls(false);
        // Request the desktop layout. The mobile share page normally contains text comments only.
        prefs.setUserAgentString("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36");
        page.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest req) {
                Uri u=req.getUrl();
                return !"https".equals(u.getScheme()) ||
                    (req.isForMainFrame() && !isWork(u));
            }
            @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                if (v==page && r.isForMainFrame()) hint.setText("网页未能打开，请检查网络后刷新。");
            }
        });
        page.setOnLongClickListener(v -> {
            WebView.HitTestResult hit=page.getHitTestResult();
            if (hit==null || (hit.getType()!=WebView.HitTestResult.IMAGE_TYPE &&
                hit.getType()!=WebView.HitTestResult.SRC_IMAGE_ANCHOR_TYPE)) return false;
            if (!addImage(hit.getExtra())) return false;
            updateCount();
            Toast.makeText(host,"已选取这张图片，请点下方查看",Toast.LENGTH_SHORT).show();
            return true;
        });
        panel.addView(page,new LinearLayout.LayoutParams(-1,0,1));
        hint=new TextView(host);
        hint.setTextSize(14);
        hint.setTextColor(Color.rgb(64,87,121));
        hint.setGravity(Gravity.CENTER);
        hint.setPadding(dp(12),dp(9),dp(12),dp(9));
        hint.setText("正在打开作品并定位评论区…");
        panel.addView(hint);
        review=control("等待加载图片",v -> showGallery());
        review.setBackgroundColor(Color.rgb(35,103,232));
        review.setTextColor(Color.WHITE);
        review.setEnabled(false);
        LinearLayout.LayoutParams layout=new LinearLayout.LayoutParams(-1,dp(47));
        layout.setMargins(dp(12),0,dp(12),dp(12));
        panel.addView(review,layout);
        container.addView(panel,new FrameLayout.LayoutParams(-1,-1));
        page.loadUrl("https://www.douyin.com/"+post);
        start();
    }

    private boolean addImage(String url) {
        if (!Transfer.allowed(url,false)) return false;
        URI uri=URI.create(url);
        if (!uri.getHost().matches("[a-zA-Z0-9.-]+\\.(douyinpic|douyinstatic|byteimg|zjcdn|ibytedtos)\\.com")) return false;
        String key=uri.getRawPath();
        if (key.contains("avatar") || key.contains("twemoji")) return false;
        if (!images.containsKey(key) && images.size()>=LIMIT) return false;
        images.put(key,url);
        return true;
    }

    private void updateCount() {
        if (images.isEmpty()) return;
        review.setEnabled(true);
        review.setText("查看图片和表情包（"+images.size()+"）");
        hint.setText(images.size()>=LIMIT ? "已收集 100 张，请先查看并保存。" :
            "向下滑动或展开回复可加载更多，也可长按图片选取。");
    }

    private boolean isWork(Uri uri) {
        return "https".equals(uri.getScheme()) && "www.douyin.com".equals(uri.getAuthority())
            && (("/"+post).equals(uri.getPath()) || ("/"+post+"/").equals(uri.getPath()));
    }

    private void scanPage() {
        if (!running || !visible()) return;
        WebView current=page;
        String currentUrl=current.getUrl();
        if (currentUrl==null || !isWork(Uri.parse(currentUrl))) {
            if (++attempts>=8) hint.setText("请确认已打开作品网页，或点击刷新后重试。");
            current.postDelayed(scan,1500);
            return;
        }
        String scroll="(() => {const el=document.querySelector('[data-e2e=\"comment-list\"]');"+
            "if(el)el.scrollIntoView({block:'start'});return !!el})()";
        if (!scrolled) current.evaluateJavascript(scroll,value -> {
            if (current==page && "true".equals(value)) scrolled=true;
        });
        current.evaluateJavascript(collector,result -> {
            if (current!=page || !running || !visible()) return;
            try {
                JSONArray batch=new JSONArray(result==null?"[]":result);
                for (int i=0;i<Math.min(batch.length(),LIMIT);i++) addImage(batch.optString(i));
            } catch (JSONException ignored) { /* the page may still be loading */ }
            updateCount();
            if (images.isEmpty() && ++attempts>=8) {
                hint.setText(scrolled ? "暂未发现配图。请下滑、展开回复，或长按图片选取。" :
                    "请查看网页是否已加载评论，必要时点刷新。可双指放大。");
            }
            current.removeCallbacks(scan);
            if (images.size()<LIMIT) current.postDelayed(scan,1500);
        });
    }

    private void showGallery() {
        if (images.isEmpty()) return;
        JSONArray items=new JSONArray(images.values());
        hide();
        home.evaluateJavascript("showCommentImages('"+post+"',"+items.toString()+")",null);
    }
    boolean visible() { return panel!=null && panel.getVisibility()==View.VISIBLE; }
    void stop() { running=false; if (page!=null) page.removeCallbacks(scan); }
    void start() { if (visible()) { stop(); running=true; page.postDelayed(scan,500); } }
    void hide() {
        stop();
        page.onPause();
        panel.setVisibility(View.GONE);
    }
    void destroy() {
        if (page==null) return;
        stop();
        container.removeView(panel);
        panel.removeView(page);
        page.stopLoading();
        page.destroy();
        page=null;
        panel=null;
        images.clear();
        attempts=0;
        scrolled=false;
    }
}
