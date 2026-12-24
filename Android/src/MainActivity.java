package cn.shiying.picker;

import android.app.Activity;
import android.content.*;
import android.net.Uri;
import android.os.Bundle;
import android.provider.MediaStore;
import android.webkit.*;
import android.widget.FrameLayout;
import java.io.*;
import java.util.concurrent.*;
import java.util.function.Consumer;

public final class MainActivity extends Activity {
    private Stickers stickers;
    private static final ExecutorService SAVES = Executors.newFixedThreadPool(2);
    private final ConcurrentMap<String,String> jobs = new ConcurrentHashMap<>();

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        requestWindowFeature(1);
        WebView web = new WebView(this);
        WebSettings prefs = web.getSettings();
        prefs.setJavaScriptEnabled(true);
        prefs.setDomStorageEnabled(true);
        prefs.setAllowFileAccess(false);
        prefs.setAllowContentAccess(false);
        prefs.setAllowUniversalAccessFromFileURLs(false);
        prefs.setAllowFileAccessFromFileURLs(false);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest req) { return true; }
        });
        web.addJavascriptInterface(this,"Phone");
        FrameLayout root=new FrameLayout(this);
        root.addView(web);
        setContentView(root);
        stickers=new Stickers(this,root,web);
        web.loadUrl("file:///android_asset/index.html");
    }

    @JavascriptInterface public void openStickers(boolean resume) {
        runOnUiThread(() -> { if (!isFinishing() && !isDestroyed()) stickers.open(resume); });
    }
    @JavascriptInterface public void dropSticker(String url) {
        runOnUiThread(() -> stickers.drop(url));
    }
    @Override public void onBackPressed() {
        if (stickers.visible()) stickers.back();
        else super.onBackPressed();
    }
    @Override protected void onPause() { stickers.pause(); super.onPause(); }
    @Override protected void onResume() { super.onResume(); stickers.resume(); }
    @Override protected void onDestroy() { stickers.destroy(); super.onDestroy(); }

    @JavascriptInterface public String sharedText() { return getIntent().getStringExtra(Intent.EXTRA_TEXT); }
    @JavascriptInterface public String pasteText() {
        ClipData c=getSystemService(ClipboardManager.class).getPrimaryClip();
        if (c==null || c.getItemCount()==0 || c.getItemAt(0).getText()==null) return "";
        return c.getItemAt(0).getText().toString();
    }
    @JavascriptInterface public void copyText(String text) {
        getSystemService(ClipboardManager.class).setPrimaryClip(ClipData.newPlainText("拾影",text));
    }
    @JavascriptInterface public String readShare(String url) {
        try { return Transfer.read(url,false); } catch (Exception e) { return ""; }
    }
    @JavascriptInterface public String videoLocation(String url) {
        try { return Transfer.read(url,true); } catch (Exception e) { return ""; }
    }
    @JavascriptInterface public String saveStatus(String name) {
        String s=jobs.get(name);
        if (s==null) return "error:保存任务已结束";
        if (s.equals("done") || s.startsWith("error:")) jobs.remove(name,s);
        return s;
    }
    @JavascriptInterface public String saveFile(String url,String filename,String alternatives) {
        if (!filename.matches("shiying-[0-9-]{15,60}\\.(mp4|png|webp|jpg|jpeg|gif|avif)") ||
            alternatives.length()>32768 || jobs.size()>=100) return "";
        boolean video=filename.endsWith(".mp4");
        if (!Transfer.allowed(url,video) || jobs.putIfAbsent(filename,"等待保存…")!=null) return "";
        String[] choices=(alternatives.isEmpty()?url:url+"\n"+alternatives).split("\n",5);
        SAVES.execute(() -> {
            Consumer<String> report=s -> jobs.put(filename,s);
            try {
                report.accept("正在连接…");
                Transfer.download(choices,video,(mime,ext,in,size) ->
                    writeGallery(filename.substring(0,filename.lastIndexOf('.')+1)+ext,mime,in,size,report),report);
                report.accept("done");
            } catch (Transfer.StorageError e) {
                report.accept("error:"+e.getMessage());
            } catch (Exception e) {
                String reason=e.getMessage();
                if (reason==null || !reason.matches("HTTP [0-9]{3}|文件传输不完整|媒体格式不符|无效视频|文件过大")) reason="连接中断或地址失效";
                report.accept("error:"+reason+"，请检查网络或重新提取");
            }
        });
        return "ok";
    }

    // The row stays invisible until the entire stream has been verified and closed.
    private void writeGallery(String name,String mime,InputStream in,long size,Consumer<String> report) throws IOException {
        boolean video=mime.equals("video/mp4");
        Uri collection=video ? MediaStore.Video.Media.EXTERNAL_CONTENT_URI : MediaStore.Images.Media.EXTERNAL_CONTENT_URI;
        ContentResolver resolver=getContentResolver();
        ContentValues values=new ContentValues();
        values.put(MediaStore.MediaColumns.DISPLAY_NAME,name);
        values.put(MediaStore.MediaColumns.MIME_TYPE,mime);
        values.put(MediaStore.MediaColumns.RELATIVE_PATH,video?"Movies/":"Pictures/");
        values.put(MediaStore.MediaColumns.IS_PENDING,1);
        Uri row=null;
        boolean complete=false;
        try {
            row=resolver.insert(collection,values);
            if (row==null) throw new Transfer.StorageError();
            try (OutputStream out=resolver.openOutputStream(row,"w")) {
                if (out==null) throw new Transfer.StorageError();
                Transfer.copy(in,out,size,Long.MAX_VALUE,report);
            }
            report.accept("正在写入系统相册…");
            values.clear();
            values.put(MediaStore.MediaColumns.IS_PENDING,0);
            if (resolver.update(row,values,null,null)!=1) throw new Transfer.StorageError();
            complete=true;
        } catch (FileNotFoundException | RuntimeException e) {
            throw new Transfer.StorageError();
        } finally {
            if (!complete && row!=null) resolver.delete(row,null,null);
        }
    }
}
