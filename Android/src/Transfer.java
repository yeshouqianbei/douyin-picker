package cn.shiying.picker;

import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.function.Consumer;
import java.util.regex.Pattern;
import java.util.regex.Matcher;

/** HTTP and stream checks shared by the phone and the JVM smoke test. */
final class Transfer {
    private static final String AGENT = "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36";
    private static final String PAGE = "https://(?:(?:www\\.)?iesdouyin\\.com/share/(?:video|note)/[0-9]{15,21}/|v\\.douyin\\.com/[a-zA-Z0-9_-]{3,80}/?)";
    static final String PLAYER = "https://aweme\\.snssdk\\.com/aweme/v1/play/\\?video_id=[a-zA-Z0-9_-]{3,128}(?:&ratio=[0-9]{3,4}p)?(?:&line=[0-9]{1,2})?";
    private static final Pattern MARKED = Pattern.compile("(?i)/(playwm|watermark)(/|$)");
    private static final Pattern WHOLE_RANGE = Pattern.compile("bytes 0-([0-9]{1,18})/([0-9]{1,18})",Pattern.CASE_INSENSITIVE);
    private static final Map<String,String> EXT = new HashMap<>();
    static {
        for (String ext : new String[]{"png","webp","gif","avif"}) EXT.put("image/"+ext,ext);
        EXT.put("image/jpeg","jpg");
        EXT.put("video/mp4","mp4");
    }

    static boolean allowed(String value, boolean video) {
        if (value == null || value.length() > 8192 || !value.startsWith("https://")) return false;
        try {
            URI u = URI.create(value);
            String h = u.getHost();
            if (h == null || u.getRawUserInfo()!=null || u.getPort()!=-1 || u.getRawFragment()!=null) return false;
            if (!video) return h.matches("[a-zA-Z0-9.-]+\\.(douyinpic|douyinvod|douyinstatic|byteimg|bytedance|zjcdn|ibytedtos|douyin)\\.com");
            if (!h.endsWith(".douyinvod.com") || MARKED.matcher(u.getPath()).find()) return false;
            if (u.getQuery()!=null) for (String s : u.getQuery().split("&")) {
                String[] kv = s.split("=",2);
                if (kv[0].matches("(?i)wm|(?:is_?|with_?)?watermark") &&
                    (kv.length<2 || !kv[1].matches("(?i)0|false"))) return false;
            }
            return true;
        } catch (IllegalArgumentException bad) { return false; }
    }

    private static HttpURLConnection open(String url, boolean media) throws IOException {
        HttpURLConnection c = (HttpURLConnection)new URL(url).openConnection();
        c.setInstanceFollowRedirects(false);
        c.setUseCaches(false);
        c.setConnectTimeout(media ? 6000 : 10000);
        c.setReadTimeout(media ? 10000 : 20000);
        c.setRequestProperty("User-Agent",AGENT);
        c.setRequestProperty("Accept-Language","zh-CN,zh;q=0.9");
        c.setRequestProperty("Accept-Encoding","identity");
        if (media) c.setRequestProperty("Referer","https://www.iesdouyin.com/");
        return c;
    }

    static String read(String url, boolean player) throws IOException {
        if (!url.matches(player ? PLAYER : PAGE)) throw new IOException("地址不受支持");
        HttpURLConnection c = open(url, player);
        try {
            int status = c.getResponseCode();
            if (status>=300 && status<400) {
                String next = c.getHeaderField("Location");
                if (next == null || (player && !allowed(next,true))) throw new IOException("播放地址不可用");
                return next;
            }
            if (player || status!=200) throw new IOException("HTTP "+status);
            try (InputStream in=c.getInputStream(); ByteArrayOutputStream out=new ByteArrayOutputStream()) {
                copy(in,out,-1,5*1024*1024,s -> {});
                return out.toString("UTF-8");
            }
        } finally { c.disconnect(); }
    }

    interface Destination {
        void save(String mime,String extension,InputStream in,long size) throws IOException;
    }
    static final class StorageError extends IOException {
        StorageError() { super("无法写入系统相册，请检查剩余空间后重试"); }
    }

    static void download(String[] choices, boolean video, Destination dest, Consumer<String> report) throws IOException {
        IOException last = new IOException("没有可用的地址");
        for (int i=0;i<choices.length;i++) {
            if (i>0) report.accept((video ? "正在切换视频线路" : "正在重试")+"（"+(i+1)+"/"+choices.length+"）");
            try {
                String u = choices[i];
                if (video && u.matches(PLAYER)) u=read(u,true);
                // The first two routes start at byte zero, independently of
                // the WebView. Retry both lines without Range if necessary.
                fetch(u,video,video && i<2,dest);
                return;
            } catch (StorageError e) { throw e; }
            catch (IOException e) { last=e; }
        }
        throw last;
    }

    static long responseSize(int status,boolean video,String range,long length) throws IOException {
        if (status==200) return length;
        if (!video || status!=206) throw new IOException("HTTP "+status);
        Matcher m=WHOLE_RANGE.matcher(range==null ? "" : range.trim());
        if (!m.matches()) throw new IOException("文件传输不完整");
        long total=Long.parseLong(m.group(2));
        if (Long.parseLong(m.group(1))+1!=total || (length>=0 && length!=total))
            throw new IOException("文件传输不完整");
        return total;
    }

    // Some sticker URLs have no suffix and the CDN labels them as binary data.
    // Inspect the signature without consuming bytes or decoding animation frames.
    static String imageType(BufferedInputStream in) throws IOException {
        in.mark(16);
        byte[] data=new byte[12];
        new DataInputStream(in).readFully(data);
        in.reset();
        String h=new String(data, StandardCharsets.ISO_8859_1);
        if (h.startsWith("GIF89a") || h.startsWith("GIF87a")) return "image/gif";
        if (h.startsWith("RIFF") && h.endsWith("WEBP")) return "image/webp";
        if (h.startsWith("\u0089PNG\r\n\032\n")) return "image/png";
        if (h.startsWith("\u00ff\u00d8\u00ff")) return "image/jpeg";
        if (h.endsWith("ftypavif") || h.endsWith("ftypavis")) return "image/avif";
        throw new IOException("媒体格式不符");
    }

    private static void fetch(String url,boolean video,boolean useRange,Destination dest) throws IOException {
        for (int step=0;step<4;step++) {
            if (!allowed(url,video)) throw new IOException("媒体地址不可用");
            HttpURLConnection c=open(url,true);
            try {
                if (useRange) c.setRequestProperty("Range","bytes=0-");
                int status=c.getResponseCode();
                if (status>=300 && status<400) {
                    String loc=c.getHeaderField("Location");
                    if (loc==null) throw new IOException("链接失效");
                    url=new URL(new URL(url),loc).toString();
                    continue;
                }
                long size=responseSize(status,video,c.getHeaderField("Content-Range"),c.getContentLengthLong());
                String mime=String.valueOf(c.getContentType()).split(";")[0].trim().toLowerCase(Locale.ROOT);
                if (video && mime.equals("application/octet-stream")) mime="video/mp4";
                try (BufferedInputStream in=new BufferedInputStream(c.getInputStream())) {
                    if (!video && (mime.equals("application/octet-stream") || mime.equals("binary/octet-stream") ||
                        mime.equals("image/gif") || mime.equals("image/webp"))) mime=imageType(in);
                    if (!EXT.containsKey(mime) || video!=mime.equals("video/mp4")) throw new IOException("媒体格式不符");
                    if (video) {
                        in.mark(16);
                        byte[] head=new byte[12];
                        new DataInputStream(in).readFully(head);
                        in.reset();
                        if (!new String(head,4,4,StandardCharsets.US_ASCII).equals("ftyp")) throw new IOException("无效视频");
                    }
                    dest.save(mime,EXT.get(mime),in,size);
                    return;
                }
            } finally { c.disconnect(); }
        }
        throw new IOException("媒体跳转过多");
    }

    static void copy(InputStream in,OutputStream out,long expected,long limit,Consumer<String> report) throws IOException {
        long done=0, last=0;
        byte[] buf=new byte[65536];
        for(int n;(n=in.read(buf))!=-1;) {
            done+=n;
            if (done>limit) throw new IOException("文件过大");
            try { out.write(buf,0,n); } catch(IOException e) { throw new StorageError(); }
            if (last==0 || done-last>=262144) {
                report.accept(expected>0 ? "保存中 "+(done*100/expected)+"%" : "保存中 "+(done/1024)+" KB");
                last=done;
            }
        }
        if (done==0 || (expected>=0 && expected!=done)) throw new IOException("文件传输不完整");
    }
}
