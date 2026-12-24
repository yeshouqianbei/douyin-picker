package cn.shiying.picker;

import android.app.Activity;
import android.app.AlertDialog;
import android.graphics.*;
import android.net.Uri;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import org.json.JSONArray;
import org.json.JSONException;
import java.io.*;
import java.net.URI;
import java.util.LinkedHashMap;
import java.util.Locale;

/** The remote browser never receives the Phone bridge. Only a user gesture starts selection. */
final class Stickers {
    private static final String SITE="https://www.douyin.com/";
    private static final int BLUE=0xff2468ef, INK=0xff183359;
    private final Activity host;
    private final FrameLayout root;
    private final WebView home;
    private final String picker;
    private final LinkedHashMap<String,String> selected=new LinkedHashMap<>();
    private LinearLayout panel;
    private WebView web;
    private TextView hint;
    private Button select,review;
    private Mask mask;

    Stickers(Activity host,FrameLayout root,WebView home) {
        this.host=host; this.root=root; this.home=home;
        StringBuilder script=new StringBuilder();
        try(BufferedReader in=new BufferedReader(new InputStreamReader(host.getAssets().open("stickers.js"),"UTF-8"))) {
            for(String line;(line=in.readLine())!=null;) script.append(line).append('\n');
        } catch(IOException e) { throw new IllegalStateException(e); }
        picker=script.toString();
    }

    private int dp(int x) {return Math.round(x*host.getResources().getDisplayMetrics().density);}
    private TextView label(String value) {
        TextView t=new TextView(host);
        t.setText(value); t.setTextSize(14); t.setTextColor(INK); t.setGravity(Gravity.CENTER);
        t.setPadding(dp(6),dp(6),dp(6),dp(6));
        return t;
    }
    private Button button(String value,View.OnClickListener fn) {
        Button b=new Button(host);
        b.setText(value); b.setTextSize(14); b.setBackgroundColor(Color.WHITE); b.setTextColor(BLUE);
        b.setOnClickListener(fn); b.setMinWidth(0); b.setMinimumWidth(0);
        b.setPadding(dp(7),0,dp(7),0);
        return b;
    }
    private boolean official(Uri u) {
        return u!=null && "https".equals(u.getScheme()) && "www.douyin.com".equals(u.getAuthority());
    }
    private boolean ready() {
        return web!=null && web.getUrl()!=null && official(Uri.parse(web.getUrl()));
    }
    void open(boolean resume) {
        if (resume && web!=null) {
            panel.setVisibility(View.VISIBLE);
            web.onResume();
            setPicking(false);
            return;
        }
        destroy();
        panel=new LinearLayout(host);
        panel.setOrientation(LinearLayout.VERTICAL);
        panel.setBackgroundColor(Color.WHITE);
        LinearLayout top=new LinearLayout(host);
        top.setGravity(Gravity.CENTER_VERTICAL);
        top.addView(button("‹ 返回",v -> back()));
        top.addView(label("www.douyin.com"),new LinearLayout.LayoutParams(0,dp(48),1));
        top.addView(button("刷新",v -> {setPicking(false);web.reload();}));
        top.addView(button("清除登录",v -> confirmClear()));
        panel.addView(top);
        FrameLayout stage=new FrameLayout(host);
        web=new WebView(host);
        WebSettings prefs=web.getSettings();
        prefs.setJavaScriptEnabled(true);
        prefs.setDomStorageEnabled(true);
        prefs.setAllowFileAccess(false);
        prefs.setAllowContentAccess(false);
        prefs.setMediaPlaybackRequiresUserGesture(true);
        prefs.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        prefs.setUseWideViewPort(true);
        prefs.setLoadWithOverviewMode(true);
        prefs.setBuiltInZoomControls(true);
        prefs.setDisplayZoomControls(false);
        prefs.setUserAgentString("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36");
        web.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest req) {
                Uri u=req.getUrl();
                return !"https".equals(u.getScheme()) || (req.isForMainFrame() && !official(u));
            }
            @Override public void onPageStarted(WebView v,String url,Bitmap icon) {
                if(v!=web)return;
                if(!official(Uri.parse(url))) {v.stopLoading();hint.setText("仅支持抖音官方网页。");return;}
                setPicking(false);
            }
            @Override public void onReceivedError(WebView v,WebResourceRequest r,WebResourceError e) {
                if(v==web && r.isForMainFrame()) hint.setText("网页未能打开，请检查网络后刷新。");
            }
        });
        stage.addView(web,new FrameLayout.LayoutParams(-1,-1));
        mask=new Mask();
        stage.addView(mask,new FrameLayout.LayoutParams(-1,-1));
        panel.addView(stage,new LinearLayout.LayoutParams(-1,0,1));
        hint=label("");
        hint.setMinHeight(dp(58));
        panel.addView(hint);
        LinearLayout bottom=new LinearLayout(host);
        bottom.setPadding(dp(10),0,dp(10),dp(10));
        select=button("选取表情",v -> {
            if(!ready()) {hint.setText("请等抖音网页加载完成。");return;}
            setPicking(mask.getVisibility()!=View.VISIBLE);
        });
        review=button("查看已选",v -> showSelected());
        bottom.addView(select,new LinearLayout.LayoutParams(0,dp(47),1));
        bottom.addView(review,new LinearLayout.LayoutParams(0,dp(47),1));
        panel.addView(bottom);
        setPicking(false);
        root.addView(panel,new FrameLayout.LayoutParams(-1,-1));
        web.loadUrl(SITE);
    }

    private void setPicking(boolean active) {
        mask.setVisibility(active?View.VISIBLE:View.GONE);
        web.setImportantForAccessibility(active?View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS:View.IMPORTANT_FOR_ACCESSIBILITY_AUTO);
        select.setText(active?"继续浏览":"选取表情");
        select.setBackgroundColor(active?0xffe5efff:BLUE);
        select.setTextColor(active?BLUE:Color.WHITE);
        hint.setText(active?"蓝框内点一张或拖框多选。选取时不会发送表情。":"登录后打开「消息」里的表情面板，切到「收藏」。先点下方「选取表情」，再点表情。");
        count();
    }
    private void count() {
        review.setEnabled(!selected.isEmpty());
        review.setText("查看已选 ("+selected.size()+")");
        review.setBackgroundColor(selected.isEmpty()?0xffeff4fd:BLUE);
        review.setTextColor(selected.isEmpty()?0xff6481ab:Color.WHITE);
    }

    private void pick(float x1,float y1,float x2,float y2) {
        if(!ready())return;
        WebView source=web;
        String args=String.format(Locale.ROOT,"(%.7f,%.7f,%.7f,%.7f)",x1,y1,x2,y2);
        source.evaluateJavascript(picker+args,result -> {
            if(source!=web || !visible() || mask.getVisibility()!=View.VISIBLE)return;
            int before=selected.size();
            boolean matched=false;
            try {
                JSONArray urls=new JSONArray(result==null?"[]":result);
                for(int i=0;i<Math.min(100,urls.length());i++){
                    String url=urls.optString(i);
                    if(!Transfer.allowed(url,false))continue;
                    URI parsed=URI.create(url);
                    if(!parsed.getHost().matches("[a-zA-Z0-9.-]+\\.(douyinpic|douyinstatic|byteimg|zjcdn|ibytedtos)\\.com"))continue;
                    String key=parsed.getRawPath();
                    if(key==null || key.length()<2)continue;
                    if(selected.size()<100 || selected.containsKey(key))selected.put(key,url);
                    matched=true;
                }
            } catch(JSONException ignored) {}
            count();
            int n=selected.size()-before;
            hint.setText(selected.size()>=100?"本次最多选 100 张，请先保存。":
                n>0?"新增 "+n+" 张。可继续点选、框选或点「查看已选」。":
                matched?"已经选过，点「查看已选」可预览。":"未找到可下载的图片地址，请放大后再选。");
        });
    }

    void drop(String url) {
        if(Transfer.allowed(url,false))selected.remove(URI.create(url).getRawPath());
    }
    private void showSelected(){
        if(selected.isEmpty())return;
        JSONArray urls=new JSONArray(selected.values());
        hide();
        home.evaluateJavascript("showStickers("+urls.toString()+")",null);
    }
    private void confirmClear(){
        new AlertDialog.Builder(host).setTitle("清除拾影内的网页登录状态？")
            .setMessage("将关闭当前页面，清除本应用的网页 Cookie 和已选表情。不会删除已保存的图片。")
            .setNegativeButton("取消",null).setPositiveButton("清除",(d,which)->{
                web.clearCache(true);
                destroy();
                home.evaluateJavascript("reset()",null);
                WebStorage.getInstance().deleteOrigin("https://www.douyin.com");
                CookieManager.getInstance().removeAllCookies(ok -> {
                    CookieManager.getInstance().flush();
                    Toast.makeText(host,"已清除网页 Cookie",Toast.LENGTH_SHORT).show();
                });
            }).show();
    }

    boolean visible(){return panel!=null && panel.getVisibility()==View.VISIBLE;}
    void back(){
        if(mask.getVisibility()==View.VISIBLE)setPicking(false);
        else hide();
    }
    void pause(){ if(visible())web.onPause(); }
    void resume(){ if(visible())web.onResume(); }
    private void hide(){
        web.onPause();
        panel.setVisibility(View.GONE);
        CookieManager.getInstance().flush();
    }
    void destroy(){
        if(web==null)return;
        root.removeView(panel);
        ((ViewGroup)web.getParent()).removeView(web);
        web.stopLoading(); web.destroy();
        web=null;panel=null;selected.clear();
    }

    // No gestures are forwarded to the page while choosing a sticker.
    private final class Mask extends View {
        final Paint pen=new Paint(Paint.ANTI_ALIAS_FLAG);
        float sx,sy,x,y;
        boolean drawing;
        Mask(){super(host);setClickable(true);setContentDescription("点选或框选表情");}
        @Override protected void onDraw(Canvas canvas){
            pen.setColor(BLUE);pen.setStyle(Paint.Style.STROKE);pen.setStrokeWidth(dp(3));
            canvas.drawRect(1,1,getWidth()-1,getHeight()-1,pen);
            if(drawing){
                RectF rect=new RectF(Math.min(sx,x),Math.min(sy,y),Math.max(sx,x),Math.max(sy,y));
                pen.setStyle(Paint.Style.FILL);pen.setColor(0x402468ef);canvas.drawRect(rect,pen);
                pen.setStyle(Paint.Style.STROKE);pen.setColor(BLUE);canvas.drawRect(rect,pen);
            }
        }
        @Override public boolean onTouchEvent(MotionEvent event){
            x=Math.max(0,Math.min(event.getX(),getWidth()));
            y=Math.max(0,Math.min(event.getY(),getHeight()));
            switch(event.getActionMasked()){
                case MotionEvent.ACTION_DOWN: sx=x;sy=y;drawing=true;break;
                case MotionEvent.ACTION_UP:
                    if(drawing && getWidth()>0 && getHeight()>0){
                        if(Math.abs(x-sx)<dp(7)||Math.abs(y-sy)<dp(7)){x=sx;y=sy;}
                        pick(Math.min(x,sx)/getWidth(),Math.min(y,sy)/getHeight(),
                            Math.max(x,sx)/getWidth(),Math.max(y,sy)/getHeight());
                    }
                    drawing=false;break;
                case MotionEvent.ACTION_POINTER_DOWN:
                case MotionEvent.ACTION_CANCEL: drawing=false;break;
            }
            invalidate();
            return true;
        }
    }
}
