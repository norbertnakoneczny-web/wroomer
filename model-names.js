(function(){
  // Display titles the way Polish buyers search for them: "BMW Seria 5 2005"
  // instead of the English "2005 BMW Series 5" that some imports produce.
  function displayTitle(value){
    let title=String(value??'').replace(/\s+/g,' ').trim();
    // A leading model year goes to the end, so the title starts with the brand.
    const year=title.match(/^((?:19|20)\d{2})\s+(\p{L}.*)$/u);
    if(year)title=year[2]+' '+year[1];
    title=title
      .replace(/\b([1-8])(?:\s*-\s*|\s+)Series\b/gi,'Seria $1')
      .replace(/\bSeries\s+([1-8])\b/gi,'Seria $1')
      .replace(/\b([A-Z]{1,3})(?:\s*-\s*|\s+)Class\b/g,'Klasa $1')
      .replace(/\bClass\s+([A-Z]{1,3})\b/g,'Klasa $1');
    return title;
  }
  globalThis.WroomerNames={displayTitle};
})();
