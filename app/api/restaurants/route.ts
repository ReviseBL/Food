import { NextResponse } from "next/server";

type CuisineId = "pizza" | "american" | "italian" | "kebab" | "asian" | "polish" | "vege";
type SearchRequest = { location?: string; coordinates?: { lat: number; lon: number } | null; radiusKm?: number; cuisines?: CuisineId[] };
type OverpassElement = { id: number; lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Record<string, string> };
type RestaurantResult = { id: string; name: string; cuisine: CuisineId; cuisineLabel: string; distanceKm: number; address: string; score: number; latitude: number; longitude: number; openingHours?: string; phone?: string; website?: string; priceTier: "$" | "$$" | "$$$"; priceSource: "osm" | "estimate"; source: "OpenStreetMap" | "Wikidata" | "Nominatim" };

const LABELS: Record<CuisineId, string> = { pizza: "Pizza", american: "Amerykańska / burgery", italian: "Kuchnia włoska", kebab: "Kebab", asian: "Kuchnia azjatycka", polish: "Kuchnia polska", vege: "Kuchnia roślinna" };

function detectKnownCuisine(raw: string): CuisineId | null {
  const value = raw.toLowerCase();
  if (/pizza|pizzeria/.test(value)) return "pizza";
  if (/burger|american|steak|barbecue|bbq|wings|tex.?mex|mcdonald/.test(value)) return "american";
  if (/italian|pasta|trattoria|osteria|spaghetti/.test(value)) return "italian";
  if (/kebab|turkish|arab|middle_eastern|gyros|shawarma|doner/.test(value)) return "kebab";
  if (/asian|chinese|japanese|thai|korean|vietnamese|ramen|sushi|indian|indonesian|malaysian|nepalese/.test(value)) return "asian";
  if (/vegan|vegetarian|plant|vege/.test(value)) return "vege";
  if (/polish|regional|pierogi|polska/.test(value)) return "polish";
  return null;
}
function detectCuisine(raw: string): CuisineId { return detectKnownCuisine(raw) ?? "polish"; }
function distanceKm(lat1: number, lon1: number, lat2: number, lon2: number) { const rad = Math.PI / 180; const a = Math.sin(((lat2-lat1)*rad)/2)**2 + Math.cos(lat1*rad)*Math.cos(lat2*rad)*Math.sin(((lon2-lon1)*rad)/2)**2; return 6371*2*Math.atan2(Math.sqrt(a),Math.sqrt(1-a)); }
function addressFrom(tags: Record<string,string>) { const street=tags["addr:street"], number=tags["addr:housenumber"]; return street ? [street,number].filter(Boolean).join(" ") : tags["addr:full"] ?? tags["addr:city"] ?? "Adres dostępny w mapach"; }
function priceFrom(tags: Record<string,string>): Pick<RestaurantResult,"priceTier"|"priceSource"> { const match=`${tags.price??""} ${tags.charge??""}`.match(/\d+(?:[.,]\d+)?/); if(match){const amount=Number(match[0].replace(",",".")); return {priceTier:amount<=35?"$":amount<=70?"$$":"$$$",priceSource:"osm"};} const context=`${tags.amenity??""} ${tags.cuisine??""} ${tags.name??""}`.toLowerCase(); return {priceTier:/fast_food|kebab|burger|pizza|food_court/.test(context)?"$":/steak|fine_dining|seafood|sushi/.test(context)?"$$$":"$$",priceSource:"estimate"}; }
function phoneFrom(tags: Record<string,string>) { return tags.phone ?? tags["contact:phone"] ?? tags.mobile ?? tags["contact:mobile"] ?? undefined; }
function websiteFrom(tags: Record<string,string>) {
  const raw=tags.website ?? tags["contact:website"] ?? tags.url ?? tags["contact:web"];
  if(!raw)return undefined;
  try{const normalized=/^[a-z][a-z\d+.-]*:\/\//i.test(raw)?raw:`https://${raw}`;const url=new URL(normalized);return url.protocol==="http:"||url.protocol==="https:"?url.toString():undefined}catch{return undefined}
}

async function geocode(location:string){const url=new URL("https://nominatim.openstreetmap.org/search");url.searchParams.set("q",location);url.searchParams.set("format","jsonv2");url.searchParams.set("limit","1");const response=await fetch(url,{headers:{"User-Agent":"co-dzis-jemy/1.0"},signal:AbortSignal.timeout(7000)});if(!response.ok)throw new Error("geocoding_failed");const data=await response.json() as Array<{lat:string;lon:string}>;if(!data[0])throw new Error("location_not_found");return{lat:Number(data[0].lat),lon:Number(data[0].lon)}}

async function searchOpenStreetMap(point:{lat:number;lon:number},radiusKm:number,cuisines:CuisineId[]){
  const patterns:Record<CuisineId,string>={pizza:"pizza|pizzeria",american:"burger|american|steak|barbecue|bbq|wings|tex.?mex|mcdonald|burger king|kfc",italian:"italian|pasta|trattoria|osteria|spaghetti",kebab:"kebab|turkish|arab|middle_eastern|gyros|shawarma|doner",asian:"asian|chinese|japanese|thai|korean|vietnamese|ramen|sushi|indian|indonesian|malaysian|nepalese",polish:"polish|regional|pierogi|bar mleczny|polska",vege:"vegan|vegetarian|plant|vege"};
  const pattern=cuisines.map(cuisine=>patterns[cuisine]).join("|");
  const around=`around:${Math.round(radiusKm*1000)},${point.lat},${point.lon}`;
  const query=`[out:json][timeout:22];(nwr(${around})["amenity"~"restaurant|fast_food|cafe"]["cuisine"~"${pattern}",i];nwr(${around})["amenity"~"restaurant|fast_food|cafe"]["name"~"${pattern}",i];);out center tags;`;
  let payload:{elements?:OverpassElement[]}|null=null;
  for(const endpoint of ["https://overpass-api.de/api/interpreter","https://overpass.kumi.systems/api/interpreter"]){try{const response=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded;charset=UTF-8","User-Agent":"co-dzis-jemy/1.0"},body:new URLSearchParams({data:query}),signal:AbortSignal.timeout(19000)});if(response.ok){payload=await response.json() as {elements?:OverpassElement[]};break}}catch{/* use backup */}}
  if(!payload)throw new Error("osm_failed");
  return (payload.elements??[]).map((element):RestaurantResult|null=>{const tags=element.tags??{},latitude=element.lat??element.center?.lat,longitude=element.lon??element.center?.lon;if(!latitude||!longitude||!tags.name)return null;const cuisine=detectCuisine(`${tags.cuisine??""} ${tags.name}`);if(!cuisines.includes(cuisine))return null;const distance=distanceKm(point.lat,point.lon,latitude,longitude);return{id:`osm-${element.id}`,name:tags.name,cuisine,cuisineLabel:LABELS[cuisine],distanceKm:Number(distance.toFixed(1)),address:addressFrom(tags),score:Math.min(98,Math.round(70+Math.max(0,20-distance*4)+element.id%9)),latitude,longitude,openingHours:tags.opening_hours,phone:phoneFrom(tags),website:websiteFrom(tags),...priceFrom(tags),source:"OpenStreetMap"}}).filter((item):item is RestaurantResult=>Boolean(item));
}

async function searchWikidata(point:{lat:number;lon:number},radiusKm:number,cuisines:CuisineId[]){
  const sparql=`SELECT DISTINCT ?item ?itemLabel ?location ?cuisineLabel ?website ?phone WHERE { VALUES ?kind { wd:Q11707 wd:Q1311064 wd:Q30022 } ?item wdt:P31/wdt:P279* ?kind; wdt:P625 ?location. OPTIONAL { ?item wdt:P2012 ?cuisine. } OPTIONAL { ?item wdt:P856 ?website. } OPTIONAL { ?item wdt:P1329 ?phone. } SERVICE wikibase:around { ?item wdt:P625 ?location. bd:serviceParam wikibase:center "Point(${point.lon} ${point.lat})"^^geo:wktLiteral; wikibase:radius "${radiusKm}". } SERVICE wikibase:label { bd:serviceParam wikibase:language "pl,en". } } LIMIT 250`;
  const url=new URL("https://query.wikidata.org/sparql");url.searchParams.set("query",sparql);url.searchParams.set("format","json");const response=await fetch(url,{headers:{Accept:"application/sparql-results+json","User-Agent":"co-dzis-jemy/1.0"},signal:AbortSignal.timeout(12000)});if(!response.ok)throw new Error("wikidata_failed");const payload=await response.json() as {results?:{bindings?:Array<Record<string,{value:string}>>}};
  return (payload.results?.bindings??[]).map((binding):RestaurantResult|null=>{const name=binding.itemLabel?.value,match=binding.location?.value?.match(/Point\(([-\d.]+) ([-\d.]+)\)/);if(!name||!match)return null;const longitude=Number(match[1]),latitude=Number(match[2]),cuisine=detectKnownCuisine(`${binding.cuisineLabel?.value??""} ${name}`);if(!cuisine||!cuisines.includes(cuisine))return null;const distance=distanceKm(point.lat,point.lon,latitude,longitude),qid=binding.item?.value?.split("/").pop()??name;return{id:`wikidata-${qid}`,name,cuisine,cuisineLabel:LABELS[cuisine],distanceKm:Number(distance.toFixed(1)),address:"Szczegóły dostępne w mapach",score:Math.round(68+Math.max(0,20-distance*4)),latitude,longitude,phone:binding.phone?.value,website:websiteFrom({website:binding.website?.value??""}),...priceFrom({amenity:"restaurant",cuisine:binding.cuisineLabel?.value??"",name}),source:"Wikidata"}}).filter((item):item is RestaurantResult=>Boolean(item));
}

async function searchNominatimFallback(point:{lat:number;lon:number},radiusKm:number,cuisines:CuisineId[]){
  const terms:Record<CuisineId,string>={pizza:"pizza",american:"burger fast food",italian:"restauracja włoska",kebab:"kebab",asian:"restauracja azjatycka",polish:"restauracja polska",vege:"restauracja wegetariańska"};
  const latDelta=radiusKm/111,lonDelta=radiusKm/(111*Math.cos(point.lat*Math.PI/180));
  const url=new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("q",terms[cuisines[0]]);url.searchParams.set("format","jsonv2");url.searchParams.set("limit","40");url.searchParams.set("bounded","1");url.searchParams.set("addressdetails","1");url.searchParams.set("extratags","1");url.searchParams.set("accept-language","pl");url.searchParams.set("viewbox",`${point.lon-lonDelta},${point.lat+latDelta},${point.lon+lonDelta},${point.lat-latDelta}`);
  const response=await fetch(url,{headers:{"User-Agent":"co-dzis-jemy/1.0 (POI fallback)"},signal:AbortSignal.timeout(9000)});if(!response.ok)throw new Error("nominatim_poi_failed");
  const data=await response.json() as Array<{place_id:number;display_name:string;name?:string;lat:string;lon:string;type?:string;category?:string;extratags?:Record<string,string>}>;
  return data.map((item):RestaurantResult|null=>{const latitude=Number(item.lat),longitude=Number(item.lon),name=item.name??item.display_name.split(",")[0];if(!Number.isFinite(latitude)||!Number.isFinite(longitude))return null;const cuisine=detectKnownCuisine(`${terms[cuisines[0]]} ${item.type??""} ${item.extratags?.cuisine??""} ${name}`)??cuisines[0];if(!cuisines.includes(cuisine))return null;const distance=distanceKm(point.lat,point.lon,latitude,longitude);if(distance>radiusKm*1.15)return null;const tags={...(item.extratags??{}),amenity:item.type??item.category??"restaurant",cuisine:item.extratags?.cuisine??"",name};return{id:`nominatim-${item.place_id}`,name,cuisine,cuisineLabel:LABELS[cuisine],distanceKm:Number(distance.toFixed(1)),address:item.display_name,score:Math.round(70+Math.max(0,20-distance*4)),latitude,longitude,openingHours:tags.opening_hours,phone:phoneFrom(tags),website:websiteFrom(tags),...priceFrom(tags),source:"Nominatim"}}).filter((item):item is RestaurantResult=>Boolean(item));
}

export async function POST(request:Request){let body:SearchRequest;try{body=await request.json() as SearchRequest}catch{return NextResponse.json({error:"Nieprawidłowe dane wejściowe"},{status:400})}const radiusKm=Math.min(10,Math.max(1,Number(body.radiusKm)||3)),cuisines=body.cuisines?.length?body.cuisines:["pizza"] as CuisineId[];try{const point=body.coordinates??await geocode(body.location?.trim()||"Warszawa");const searches=await Promise.allSettled([searchOpenStreetMap(point,radiusKm,cuisines),searchWikidata(point,radiusKm,cuisines)]);let combined=searches.flatMap(result=>result.status==="fulfilled"?result.value:[]);let fallbackUsed=false;if(!combined.length){try{combined=await searchNominatimFallback(point,radiusKm,cuisines);fallbackUsed=true}catch{/* all providers unavailable */}}const seen=new Set<string>();const results=combined.filter(item=>{const name=item.name.toLowerCase().replace(/[^a-ząćęłńóśźż0-9]/g,"");const key=`${name}-${item.latitude.toFixed(3)}-${item.longitude.toFixed(3)}`;if(seen.has(key))return false;seen.add(key);return true}).sort((a,b)=>a.distanceKm-b.distanceKm||b.score-a.score);return NextResponse.json({results,demoMode:!results.length&&searches.every(result=>result.status==="rejected"),sources:[...searches.map((result,index)=>result.status==="fulfilled"?["OpenStreetMap","Wikidata"][index]:null).filter(Boolean),...(fallbackUsed?["Nominatim"]:[])]})}catch{return NextResponse.json({results:[],demoMode:true})}}
