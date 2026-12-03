(function(){
  const storage='https://bdpydgsfowtuvjnkyeeg.supabase.co/storage/v1/object/public/';
  const width='(max-width: 767px)';
  function mobilePath(path,extension='webp'){
    const slash=path.lastIndexOf('/');
    return path.slice(0,slash+1)+'mobile/'+path.slice(slash+1).replace(/\.[^.]+$/,'')+'.'+extension;
  }
  function variants(url){
    if(typeof url!=='string'||!url.startsWith(storage))return [];
    const path=url.slice(storage.length);
    if(path.includes('/mobile/'))return [];
    if(/^images\/[\da-f-]+\/dkimport-(?:4f82945f|f9a1f80d|e113cf9f)\/\d+\.webp$/.test(path))return [storage+mobilePath(path)];
    if(/^(?:ogloszenia|images)\/.+\/v2_[^/]+\.(?:webp|jpg)$/.test(path))return [storage+mobilePath(path,path.endsWith('.jpg')?'jpg':'webp')];
    if(!path.startsWith('ogloszenia/'))return [];
    const mobile=storage+mobilePath(path);
    const mirror=mobile.replace('/public/ogloszenia/','/public/images/');
    return /\.jpe?g$/i.test(path)?[mirror,mobile]:[mobile,mirror];
  }
  function mobile(){return typeof matchMedia==='function'&&matchMedia(width).matches;}
  function photoUrl(value){
    if(value&&typeof value==='object')value=value.url||value.src||value.image_url;
    if(typeof value!=='string')return '';
    try{
      const url=new URL(value);
      return url.protocol==='https:'||url.protocol==='http:'?url.href:'';
    }catch{return '';}
  }
  function photoList(value){
    if(typeof value==='string'&&value.trimStart().startsWith('[')){
      try{value=JSON.parse(value);}catch{return [];}
    }
    return (Array.isArray(value)?value:[value]).map(photoUrl).filter(Boolean);
  }
  function listingPhotos(car,coverFirst=true){
    let photos=photoList(car.images);
    if(!photos.length)photos=photoList(car.zdjecia);
    const cover=photoUrl(car.image_url)||photoUrl(car.image);
    if(cover)photos=coverFirst?[cover,...photos]:[...photos,cover];
    return [...new Set(photos)];
  }
  function candidates(urls){
    return mobile()?urls.flatMap(url=>[...variants(url),url]):urls;
  }
  function show(img,urls){
    const queue=[...new Set(urls.filter(Boolean))];
    const frame=img.closest('[data-photo-frame]');
    const placeholder=frame?.querySelector('[data-photo-empty]');
    const count=frame?.querySelector('[data-photo-count]');
    let index=0;
    function advance(){
      const url=queue[index++];
      img.hidden=!url;
      if(placeholder)placeholder.hidden=Boolean(url);
      if(count)count.hidden=!url;
      if(url){
        img.src=url;
      }else{
        img.onerror=null;
        img.removeAttribute('src');
      }
    }
    img.onerror=advance;
    advance();
  }
  function set(img,urls,preferred){
    if(!img)return;
    show(img,[preferred,...candidates(Array.isArray(urls)?urls:urls?[urls]:[])]);
  }
  function retry(img){
    const source=img.parentElement?.localName==='picture'?img.parentElement.querySelector('source'):null;
    const url=img.getAttribute('src');
    const fallback=source&&mobile()&&url?[...variants(url).slice(1),url]:[];
    if(!source&&img.dataset.original&&img.dataset.original!==url)fallback.push(img.dataset.original);
    source?.remove();
    show(img,[...fallback,...candidates(photoList(img.dataset.photoAlternatives))]);
  }
  async function resize(file,max,quality){
    const url=URL.createObjectURL(file);
    try{
      const image=new Image();
      await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(new Error('Nie można odczytać zdjęcia: '+file.name));image.src=url;});
      const scale=Math.min(1,max/Math.max(image.naturalWidth,image.naturalHeight));
      const canvas=document.createElement('canvas');
      canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));
      canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
      const context=canvas.getContext('2d',{alpha:false});
      if(!context)throw new Error('Brak obsługi kompresji zdjęć.');
      context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);
      context.drawImage(image,0,0,canvas.width,canvas.height);
      const encode=type=>new Promise(resolve=>canvas.toBlob(resolve,type,quality));
      let blob=await encode('image/webp');
      if(blob?.type!=='image/webp')blob=await encode('image/jpeg');
      canvas.width=0;canvas.height=0;
      if(!blob||!['image/webp','image/jpeg'].includes(blob.type))throw new Error('Nie udało się skompresować zdjęcia: '+file.name);
      return {blob,extension:blob.type==='image/webp'?'webp':'jpg'};
    }finally{URL.revokeObjectURL(url);}
  }
  async function upload(bucket,owner,file,index,paths){
    const desktop=await resize(file,1600,0.78);
    const phone=await resize(file,800,0.65);
    const path=owner+'/v2_'+Date.now()+'_'+index+'_'+Math.random().toString(36).slice(2,8)+'.'+desktop.extension;
    const phonePath=mobilePath(path,phone.extension);
    if(phone.extension!==desktop.extension)throw new Error('Przeglądarka nie zapisała obu wersji zdjęcia w tym samym formacie.');
    for(const [target,photo] of [[path,desktop],[phonePath,phone]]){
      const {error}=await bucket.upload(target,photo.blob,{contentType:photo.blob.type,upsert:false});
      if(error)throw new Error('Nie udało się zapisać obu wersji zdjęcia: '+error.message);
      paths.push(target);
    }
    return bucket.getPublicUrl(path).data.publicUrl;
  }
  globalThis.WroomerPhotos={variants,mobile,listingPhotos,set,retry,upload};
})();
