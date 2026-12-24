package cn.shiying.picker;

import java.io.*;
import java.util.Arrays;

public class TransferTest {
    static void check(boolean pass) {
        if (!pass) throw new AssertionError();
    }

    public static void main(String[] args) throws Exception {
        for (String head : new String[]{"GIF89a123456","RIFF1234WEBP"}) {
            byte[] bytes=head.getBytes("US-ASCII");
            BufferedInputStream in=new BufferedInputStream(new ByteArrayInputStream(bytes));
            check(Transfer.imageType(in).equals(head.startsWith("GIF")?"image/gif":"image/webp"));
            ByteArrayOutputStream saved=new ByteArrayOutputStream();
            Transfer.copy(in,saved,bytes.length,1024,s->{});
            check(Arrays.equals(bytes,saved.toByteArray()));
        }
        check(Transfer.responseSize(200,true,null,42)==42);
        check(Transfer.responseSize(206,true,"bytes 0-41/42",42)==42);
        check(Transfer.responseSize(206,true,"bytes 0-41/42",-1)==42);
        for(String range:new String[]{null,"bytes 0-40/42","bytes 1-41/42","bytes 0-41/*","bytes 0-39/40"}) {
            try {
                Transfer.responseSize(206,true,range,42);
                throw new AssertionError("Partial response accepted: "+range);
            } catch(IOException expected) { /* do not publish a truncated MP4 */ }
        }
        try {
            Transfer.responseSize(206,false,"bytes 0-41/42",42);
            throw new AssertionError("Unexpected partial image response accepted");
        } catch(IOException expected) { /* image handling is unchanged */ }
        String cdn = "https://v-test.douyinvod.com/";
        check(Transfer.allowed(cdn+"path?wm=0",true));
        for (String url:new String[]{"https://127.0.0.1/x","http://v-test.douyinvod.com/a",
                "https://v-test.douyinvod.com.invalid/a",cdn+"playwm/",cdn+"video?watermark=1",
                cdn+"x?wm=0&wm=1",cdn+"x?is_watermark=true"}) {
            check(!Transfer.allowed(url,true));
        }
        byte[] data = new byte[10684591];
        Arrays.fill(data,(byte)23);
        ByteArrayOutputStream out=new ByteArrayOutputStream();
        Transfer.copy(new ByteArrayInputStream(data),out,data.length,Long.MAX_VALUE,s -> {});
        check(Arrays.equals(data,out.toByteArray()));
        for (long size:new long[]{0,8,10}) {
            try {
                Transfer.copy(new ByteArrayInputStream(new byte[9]),out,size,100,s -> {});
                throw new AssertionError("Mismatched content length accepted");
            } catch (IOException expected) { /* refuse incomplete streams */ }
        }
        try {
            Transfer.copy(new ByteArrayInputStream(data),new OutputStream(){
                public void write(int b) throws IOException { throw new IOException(); }
            },data.length,Long.MAX_VALUE,s -> {});
            throw new AssertionError("Write failure ignored");
        } catch (Transfer.StorageError expected) { /* storage errors must not retry the network */ }
        System.out.println("Transfer tests passed");
    }
}
