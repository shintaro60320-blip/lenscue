'use strict';
async function readScriptFile(file){
  const ext=file.name.toLowerCase().split('.').pop();
  const invalid=()=>{throw new Error('この原稿を読めません。Word（.docx）かテキスト（.txt）で保存し直してください。')};
  if(!['txt','md','csv','docx'].includes(ext)) invalid();
  if(file.size>(ext==='docx'?16:2)*1024*1024)throw new Error('ファイルが大きすぎます。本文だけのテキストを選んでください。');
  const bytes=new Uint8Array(await file.arrayBuffer());
  let content='';
  if(ext!=='docx'){
    const bom=bytes[0]===255&&bytes[1]===254?'utf-16le':bytes[0]===254&&bytes[1]===255?'utf-16be':'utf-8';
    try{ content=new TextDecoder(bom,{fatal:true}).decode(bytes); }
    catch{try{content=new TextDecoder('shift_jis',{fatal:true}).decode(bytes)}catch{invalid()}}
    if(/[\u0000-\u0008\u000e-\u001f]/.test(content))invalid();
  }else{
    try{
      const view=new DataView(bytes.buffer);
      const u16=i=>view.getUint16(i,true), u32=i=>view.getUint32(i,true);
      let end=bytes.length-22;
      const lo=Math.max(0,end-65535);
      while(end>=lo&&u32(end)!==0x06054b50)end--;
      if(end<lo||u16(end+10)>6000)invalid();
      let cursor=u32(end+16);
      const decode=new TextDecoder('utf-8',{fatal:true});
      for(let i=0;i<u16(end+10);i++){
        if(u32(cursor)!==0x02014b50)invalid();
        const size=u16(cursor+28);
        const name=decode.decode(bytes.subarray(cursor+46,cursor+46+size));
        if(name!=='word/document.xml'){
          cursor+=46+size+u16(cursor+30)+u16(cursor+32);continue;
        }
        const method=u16(cursor+10), packed=u32(cursor+20), unpacked=u32(cursor+24), limit=4*1024*1024;
        const offset=u32(cursor+42);
        if(unpacked>limit || u32(offset)!==0x04034b50 || (u16(cursor+8)&1))invalid();
        const start=offset+30+u16(offset+26)+u16(offset+28);
        if(start+packed>bytes.length)invalid();
        let xml=bytes.subarray(start,start+packed);
        if(method===8){
          const reader=new Blob([xml]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
          xml=new Uint8Array(unpacked);
          let c=0;
          while(true){
            const {done,value}=await reader.read();
            if(done)break;
            if(c+value.length>unpacked){await reader.cancel();invalid()}
            xml.set(value,c);c+=value.length;
          }
          if(c!==unpacked)invalid();
        }else if(method!==0||packed!==unpacked)invalid();
        const raw=decode.decode(xml);
        if(/<!DOCTYPE|<!ENTITY/i.test(raw))invalid();
        const doc=new DOMParser().parseFromString(raw,'application/xml');
        if(doc.documentElement.localName!=='document'||doc.getElementsByTagName('parsererror').length)invalid();
        const ns=doc.documentElement.namespaceURI;
        const pieces=[];
        for(const el of doc.getElementsByTagNameNS(ns,'*')){
          if(el.localName==='p') pieces.push('\n');
          else if(el.localName==='t')pieces.push(el.textContent);
          else if(['br','cr'].includes(el.localName))pieces.push('\n');
          else if(el.localName==='tab')pieces.push('\t');
        }
        content=pieces.join('').trim();
        break;
      }
      if(!content)invalid();
    }catch{invalid()}
  }
  if(!content.trim())throw new Error('原稿が空です。文章が入ったファイルを選んでください。');
  if(content.length>100000)throw new Error('10万文字以内になるよう原稿を分けてください。');
  return content.replace(/\r\n?/g,'\n').trim();
}
