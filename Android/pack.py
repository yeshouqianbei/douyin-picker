from zipfile import ZipFile,ZIP_DEFLATED
import struct
# AAPT builds do not always align stored entries. Repack before signing,
# adding an Android alignment extra field when the payload would be unaligned.
with ZipFile('unaligned.apk') as source, ZipFile('build/aligned.apk','w') as archive:
    for member in source.infolist():
        payload=source.read(member)
        member.extra=b''
        if member.compress_type==0:
            offset=archive.fp.tell()+30+len(member.filename.encode('utf-8'))
            if offset%4:
                pad=(-(offset+6))%4
                member.extra=struct.pack('<HHH',0xd935,2+pad,4)+bytes(pad)
        archive.writestr(member,payload)
    archive.write('classes.dex','classes.dex',compress_type=ZIP_DEFLATED)
with ZipFile('build/aligned.apk') as apk, open('build/aligned.apk','rb') as data:
    assert not apk.testzip()
    for member in apk.infolist():
        if member.compress_type!=0:continue
        data.seek(member.header_offset+26)
        nm,extra=struct.unpack('<HH',data.read(4))
        start=data.tell()+nm+extra
        assert start%4==0
        print(member.filename,'aligned at',start)
