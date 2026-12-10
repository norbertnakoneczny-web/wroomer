/* WROOMER.PL — anonimowy licznik odsłon do panelu administratora.
   Zapisuje tylko: ścieżkę strony, domenę, z której przyszedł odwiedzający, typ urządzenia i źródło kampanii (utm_source).
   Bez ciasteczek, bez identyfikatorów i bez adresu IP. */
(function(){
  try{
    if(localStorage.getItem('wroomer_exclude_own_visits')==='1')return;
    if(navigator.webdriver||/bot|crawl|spider|slurp|preview|lighthouse|headless/i.test(navigator.userAgent))return;
    var p=location.pathname||'/';
    if(/^\/(panel-admin|admin|diagnostyka|index-13)\.html$/.test(p))return;
    var q=new URLSearchParams(location.search);
    if(q.get('ogloszenie'))p+='?ogloszenie='+q.get('ogloszenie').slice(0,40);
    var ref=null;
    try{if(document.referrer){var h=new URL(document.referrer).hostname.replace(/^www\./,'');ref=h.slice(0,100)||null;}}catch(e){}
    var ua=navigator.userAgent,device=/iPad|Tablet/i.test(ua)?'tablet':/Mobi|Android|iPhone/i.test(ua)?'mobile':'desktop';
    var utm=(q.get('utm_source')||'').slice(0,60)||null;
    var KEY='sb_publishable_S1qH_mBZaX7-bzmfJ0IVGA_6hxGbJWd';
    fetch('https://bdpydgsfowtuvjnkyeeg.supabase.co/rest/v1/odwiedziny',{method:'POST',keepalive:true,
      headers:{apikey:KEY,Authorization:'Bearer '+KEY,'Content-Type':'application/json',Prefer:'return=minimal'},
      body:JSON.stringify({path:p.slice(0,300),ref:ref,device:device,utm:utm})}).catch(function(){});
  }catch(e){}
})();
