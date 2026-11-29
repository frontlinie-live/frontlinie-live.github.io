"""Baut data/map.json für Frontlinie 1939.

Aufruf:  python build_map.py <rohdaten-ordner> <ausgabe.json>

Rohdaten:
  world_1938.geojson  – Grenzen 1938 (github.com/aourednik/historical-basemaps, GPL-3.0)
  places.geojson      – Natural Earth 10m populated places simple (gemeinfrei)
  regions.geojson     – Natural Earth 50m geography regions polys (gemeinfrei)

Jede Provinz ist eine Voronoi-Zelle um eine echte Stadt, zugeschnitten auf
die Landesgrenzen von 1938/39. Meereszonen sind Voronoi-Zellen um Hand-Punkte.
"""
import json, math, sys, random
from collections import defaultdict
import numpy as np
import shapely
from shapely.geometry import shape, Point, Polygon, MultiPolygon, MultiPoint, LineString, box, mapping
from shapely.ops import unary_union, polylabel
from shapely.strtree import STRtree

random.seed(7)
RAW, OUT = sys.argv[1], sys.argv[2]

# ---------------------------------------------------------------- Projektion
W = 3600.0                      # Karteneinheiten für 360° Länge
LAT_MIN, LAT_MAX = -57.0, 83.5
K = W / (2 * math.pi)

def miller(lat):
    p = math.radians(lat)
    return 1.25 * math.log(math.tan(math.pi / 4 + 0.4 * p))

Y_TOP = miller(LAT_MAX)
H = (Y_TOP - miller(LAT_MIN)) * K

def proj(lon, lat):
    lat = max(LAT_MIN, min(LAT_MAX, lat))
    return ((lon + 180.0) / 360.0 * W, (Y_TOP - miller(lat)) * K)

def inv_miller(y):
    m = Y_TOP - y / K
    return math.degrees(2.5 * math.atan(math.exp(m / 1.25)) - 0.625 * math.pi)

def proj_geom(g):
    return shapely.transform(g, lambda a: np.array([proj(x, y) for x, y in a]))

def hav(lon1, lat1, lon2, lat2):
    dlon = abs(lon1 - lon2)
    if dlon > 180: dlon = 360 - dlon
    p1, p2 = math.radians(lat1), math.radians(lat2)
    a = math.sin((p2 - p1) / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(math.radians(dlon) / 2) ** 2
    return 6371 * 2 * math.asin(min(1, math.sqrt(a)))

def km2(g):  # grobe Fläche in km² für lon/lat-Geometrie
    c = g.centroid
    return g.area * 12364 * max(0.05, math.cos(math.radians(c.y)))

# ---------------------------------------------------------------- Besitzer 1939
OWN = {
 'Luxembourg':'LUX','Switzerland':'SWI','Spain':'SPA','United Kingdom':'ENG','Bhutan':'ENG','Qatar':'ENG',
 'Trucial Oman':'ENG','Cuba':'CUB','Laos':'FRA','Haiti':'HAI','Dominican Republic':'DOM','Philippines':'USA',
 'Puerto Rico':'USA','Jamaica':'ENG','Nicaragua':'NIC','Cambodia':'FRA','Costa Rica':'COS','Sierra Leone':'ENG',
 'Ceylon':'ENG','Panama':'PAN','Guyana':'ENG','Liberia':'LIB','Belgian Congo':'BEL',
 'Tanzania, United Republic of':'ENG','Rwanda (Belgium)':'BEL','Burundi':'BEL','Angola (Portugal)':'POR',
 'Northern Rhodesia':'ENG','Malawi':'ENG','Bolivia':'BOL','Mozambique (Portugal)':'POR','Madagascar (France)':'FRA',
 'Southern Rhodesia':'ENG','Chile':'CHL','Botswana':'ENG','Paraguay':'PAR','Swaziland':'ENG','Lesotho':'ENG',
 'New Zealand':'NZL','Argentina':'ARG','Estonia':'EST','Latvia':'LAT','Lithuania':'LIT','Ireland':'IRE',
 'Mongolia':'MON','Belgium':'BEL','France':'FRA','Albania':'ITA','Portugal':'POR','Turkey':'TUR','Iran':'PER',
 'Afghanistan':'AFG','Syria (France)':'FRA','Tunisia':'FRA','Algeria (France)':'FRA','Morocco (France)':'FRA',
 'Mexico':'MEX','Kuwait':'ENG','Siam':'SIA','Belize':'ENG','Guatemala':'GUA','Honduras':'HON','El Salvador':'ELS',
 'Colombia':'COL','Gold Coast':'ENG','Togo':'FRA','Malaysia':'ENG','Suriname':'HOL','French Guiana':'FRA',
 'Equatorial Guinea':'SPA','Peru':'PRU','Brazil':'BRA','Uruguay':'URU','Netherlands':'HOL','Nigeria':'ENG',
 'French Cameroons':'FRA','Jordan':'ENG','Libya':'ITA','Israel':'ENG','Egypt':'ENG','Nepal':'NEP','Sudan':'ENG',
 'Eritrea (Italy)':'ITA','Ethiopia (Italy)':'ITA','Gambia, The':'ENG','French Somaliland':'FRA',
 'Guinea-Bissau':'POR','Venezuela':'VEN','Trinidad':'ENG','Brunei':'ENG','Kenya':'ENG','Uganda':'ENG',
 'Dutch East Indies':'HOL','Norway':'NOR','Bulgaria':'BUL','Romania':'ROM','French Indo-China':'FRA',
 'Cochin China':'FRA','Yemen (UK)':'ENG','Saudi Arabia':'SAU','Italian Somaliland':'ITA',
 'British Somaliland':'ENG','French West Africa':'FRA','French Equatorial Africa':'FRA','Spanish Sahara':'SPA',
 'Rio De Oro':'SPA','Walbis Bay':'SAF','Tibet':'TIB','Chinese warlords':'CHI','Xinjiang':'SIN',
 'Czechoslovakia':'GER','Hungary':'HUN','Germany':'GER','Bahamas':'ENG','Poland':'POL','Sweden':'SWE',
 'Dominion of Newfoundland':'ENG','Canada':'CAN','United States':'USA','Congo (France)':'FRA','Australia':'AST',
 'Finland':'FIN','Denmark':'DEN','Yugoslavia':'YUG','Italy':'ITA','Ecuador':'ECU','Oman (British Raj)':'ENG',
 'British Raj':'ENG','USSR':'SOV','Muscat and Oman':'ENG','Mandatory Palestine (GB)':'ENG','Yemen':'YEM',
 'Mesopotamia (GB)':'IRQ',"Emirate of Bin Shal'an":'SAU','Hejaz':'SAU','Hail':'SAU','Greece':'GRE',
 'Armenia':'SOV','Union of South Africa':'SAF','New Hebrides':'FRA','New Caledonia':'FRA','Guam':'USA',
 'Empire of Japan':'JAP','Gilbert and Ellice Islands':'ENG','Saipan':'JAP','American Samoa':'USA','Fiji':'ENG',
 'Samoa':'NZL','Hong Kong':'ENG','Tonga':'ENG','India':'ENG',
}
SKIP = {'Andorra','Niue','Wallis and Futuna Islands','Rapa Nui','Antigua and Barbuda','Barbados','Dominica','Grenada',
        'Martinique','Montserrat','Anguilla','Saint Kitts and Nevis','Saint Lucia','Saint Vincent and the Grenadines',
        'United States Virgin Islands','Guadeloupe','Netherlands Antilles','Saint Martin','Saint Barthelemy',
        'Turks and Caicos Islands','Gilbert and Ellice Islands','American Samoa','Tonga','Samoa'}

NAMES = {
 'GER':'Deutsches Reich','ENG':'Großbritannien','FRA':'Frankreich','SOV':'Sowjetunion','USA':'Vereinigte Staaten',
 'JAP':'Japan','ITA':'Italien','LUX':'Luxemburg','SWI':'Schweiz','SPA':'Spanien','CUB':'Kuba','HAI':'Haiti',
 'DOM':'Dominikanische Rep.','NIC':'Nicaragua','COS':'Costa Rica','PAN':'Panama','LIB':'Liberia','BEL':'Belgien',
 'POR':'Portugal','BOL':'Bolivien','CHL':'Chile','PAR':'Paraguay','NZL':'Neuseeland','ARG':'Argentinien',
 'EST':'Estland','LAT':'Lettland','LIT':'Litauen','IRE':'Irland','MON':'Mongolei','TUR':'Türkei','PER':'Iran',
 'AFG':'Afghanistan','MEX':'Mexiko','SIA':'Siam','GUA':'Guatemala','HON':'Honduras','ELS':'El Salvador',
 'COL':'Kolumbien','HOL':'Niederlande','PRU':'Peru','BRA':'Brasilien','URU':'Uruguay','NEP':'Nepal',
 'VEN':'Venezuela','NOR':'Norwegen','BUL':'Bulgarien','ROM':'Rumänien','SAU':'Saudi-Arabien','TIB':'Tibet',
 'CHI':'China','SIN':'Sinkiang','HUN':'Ungarn','POL':'Polen','SWE':'Schweden','CAN':'Kanada','AST':'Australien',
 'FIN':'Finnland','DEN':'Dänemark','YUG':'Jugoslawien','ECU':'Ecuador','YEM':'Jemen','IRQ':'Irak',
 'GRE':'Griechenland','SAF':'Südafrika','SLK':'Slowakei',
}

FNAME_DE = {'Czechoslovakia': 'Karpaten', 'Empire of Japan': 'Mandschurei', 'Denmark': 'Grönland', 'Chinese warlords': 'China', 'British Raj': 'Indien', 'USSR': 'Sibirien', 'French West Africa': 'Französisch-Westafrika',
            'French Equatorial Africa': 'Französisch-Äquatorialafrika', 'Algeria (France)': 'Algerien', 'Libya': 'Libyen',
            'Sudan': 'Sudan', 'Egypt': 'Ägypten', 'Belgian Congo': 'Belgisch-Kongo', 'Saudi Arabia': 'Arabien',
            'Australia': 'Australien', 'Canada': 'Kanada', 'Brazil': 'Brasilien', 'Xinjiang': 'Sinkiang', 'Tibet': 'Tibet',
            'Mongolia': 'Mongolei', 'Iran': 'Persien', 'United States': 'USA', 'Argentina': 'Argentinien'}

# Hauptstädte (Stadtname wie in Natural Earth, Land-Tag)
CAPITALS = {
 'GER':'Berlin','ENG':'London','FRA':'Paris','SOV':'Moscow','USA':'Washington, D.C.','JAP':'Tokyo','ITA':'Rome',
 'POL':'Warsaw','CHI':'Chongqing','SPA':'Madrid','TUR':'Ankara','SWE':'Stockholm','NOR':'Oslo','FIN':'Helsinki',
 'ROM':'Bucharest','HUN':'Budapest','YUG':'Belgrade','GRE':'Athens','BUL':'Sofia','HOL':'Amsterdam','BEL':'Brussels',
 'DEN':'Kobenhavn','POR':'Lisbon','SWI':'Bern','CAN':'Ottawa','AST':'Canberra','SAF':'Pretoria','NZL':'Wellington',
 'BRA':'Rio de Janeiro','ARG':'Buenos Aires','MEX':'Mexico City','PER':'Tehran','IRQ':'Baghdad','SAU':'Riyadh',
 'EST':'Tallinn','LAT':'Riga','LIT':'Kaunas','IRE':'Dublin','SLK':'Bratislava','SIA':'Bangkok','MON':'Ulaanbaatar',
 'AFG':'Kabul','TIB':'Lhasa','SIN':'Urumqi','NEP':'Kathmandu','YEM':"Sanaa",'LUX':'Luxembourg','COL':'Bogota',
 'VEN':'Caracas','PRU':'Lima','CHL':'Santiago','BOL':'La Paz','PAR':'Asuncion','URU':'Montevideo','ECU':'Quito',
 'CUB':'Havana','HAI':'Port-au-Prince','DOM':'Santo Domingo','GUA':'Guatemala','HON':'Tegucigalpa',
 'ELS':'San Salvador','NIC':'Managua','COS':'San Jose','PAN':'Panama City','LIB':'Monrovia',
}

# Historische / deutsche Namen
RENAME = {
 'Shenyeng':'Mukden','Keelung':'Kiirun',
 'Kobenhavn':'Kopenhagen','Lvov':'Lemberg','Koszalin':'Köslin','Zielona Gora':'Grünberg','Hrodna':'Grodno',
 'Rivne':'Rowno','Archangel':'Archangelsk','Chernivtsi':'Czernowitz','Cluj-Napoca':'Klausenburg','Brasov':'Kronstadt',
 'Timisoara':'Temeswar','Nikel':'Petsamo','Vyborg':'Wiborg','Tartu':'Dorpat','Liepaga':'Libau','Daugavpils':'Dünaburg',
 'Gdansk':'Danzig','Wroclaw':'Breslau','Kaliningrad':'Königsberg','St. Petersburg':'Leningrad','Saint Petersburg':'Leningrad',
 'Volgograd':'Stalingrad','Jakarta':'Batavia','Ho Chi Minh City':'Saigon','Beijing':'Peking','Szczecin':'Stettin',
 'Olsztyn':'Allenstein','Klaipeda':'Memel','Lviv':'Lemberg','Vilnius':'Wilna','Samara':'Kuibyschew',
 'Nizhny Novgorod':'Gorki','Yekaterinburg':'Swerdlowsk','Donetsk':'Stalino','Dnipro':'Dnjepropetrowsk',
 'Dnipropetrovsk':'Dnjepropetrowsk','Tbilisi':'Tiflis','Mumbai':'Bombay','Chennai':'Madras','Kolkata':'Kalkutta',
 'Yangon':'Rangun','Harare':'Salisbury','Kinshasa':'Léopoldville','Maputo':'Lourenço Marques','Ulaanbaatar':'Ulan Bator',
 'Shenyang':'Mukden','Changchun':'Hsinking','Taipei':'Taihoku','Bishkek':'Frunse','Dushanbe':'Stalinabad',
 'Almaty':'Alma-Ata','Astana':'Akmolinsk','Chisinau':'Kischinau','Munich':'München','Cologne':'Köln',
 'Nuremberg':'Nürnberg','Vienna':'Wien','Prague':'Prag','Warsaw':'Warschau','Moscow':'Moskau','Rome':'Rom',
 'Naples':'Neapel','Milan':'Mailand','Turin':'Turin','Venice':'Venedig','Florence':'Florenz','Genoa':'Genua',
 'Copenhagen':'Kopenhagen','Brussels':'Brüssel','Antwerpen':'Antwerpen','The Hague':'Den Haag','Lisbon':'Lissabon',
 'Athens':'Athen','Belgrade':'Belgrad','Bucharest':'Bukarest','Tehran':'Teheran','Baghdad':'Bagdad',
 'Cairo':'Kairo','Alexandria':'Alexandria','Algiers':'Algier','Tunis':'Tunis','Tripoli':'Tripolis','Damascus':'Damaskus',
 'Beirut':'Beirut','Jerusalem':'Jerusalem','Tokyo':'Tokio','Kyoto':'Kyoto','Seoul':'Keijō','Busan':'Fusan',
 'Pyongyang':'Heijō','Guangzhou':'Kanton','Nanjing':'Nanking','Chongqing':'Chungking','Tianjin':'Tientsin',
 'Washington, D.C.':'Washington','Mexico City':'Mexiko-Stadt','Kiev':'Kiew','Kyiv':'Kiew','Kharkiv':'Charkow',
 'Odesa':'Odessa','Zaporizhzhia':'Saporoschje','Minsk':'Minsk','Smolensk':'Smolensk','Arkhangelsk':'Archangelsk',
 'Murmansk':'Murmansk','Gothenburg':'Göteborg','Goteborg':'Göteborg','Helsinki':'Helsinki','Turku':'Åbo',
 'Poznan':'Posen','Krakow':'Krakau','Lodz':'Lodz','Bydgoszcz':'Bromberg','Katowice':'Kattowitz','Brno':'Brünn',
 'Plzen':'Pilsen','Bratislava':'Pressburg','Kosice':'Kaschau','Ljubljana':'Laibach','Zagreb':'Agram',
 'Istanbul':'Istanbul','Izmir':'Smyrna','Bangkok':'Bangkok','Singapore':'Singapur','Manila':'Manila',
 'Hanoi':'Hanoi','Kaunas':'Kaunas','Riga':'Riga','Tallinn':'Reval','Strasbourg':'Straßburg','Metz':'Metz',
 'Lille':'Lille','Marseille':'Marseille','Lyon':'Lyon','Bordeaux':'Bordeaux','Brest':'Brest','Nantes':'Nantes',
 'Gibraltar':'Gibraltar','Seville':'Sevilla','Saragossa':'Saragossa','Zaragoza':'Saragossa','Valencia':'Valencia',
 'Barcelona':'Barcelona','Wilmington':'Wilmington','Hong Kong':'Hongkong','Kuala Lumpur':'Kuala Lumpur',
 'Rangoon':'Rangun','Delhi':'Delhi','New Delhi':'Delhi','Karachi':'Karatschi','Lahore':'Lahore','Hyderabad':'Hyderabad',
 'Novosibirsk':'Nowosibirsk','Krasnoyarsk':'Krasnojarsk','Irkutsk':'Irkutsk','Vladivostok':'Wladiwostok',
 'Khabarovsk':'Chabarowsk','Omsk':'Omsk','Chelyabinsk':'Tscheljabinsk','Perm':'Molotow','Ufa':'Ufa','Kazan':'Kasan',
 'Rostov':'Rostow','Rostov-on-Don':'Rostow','Krasnodar':'Krasnodar','Baku':'Baku','Grozny':'Grosny','Astrakhan':'Astrachan',
 'Saratov':'Saratow','Voronezh':'Woronesch','Yaroslavl':'Jaroslawl','Tula':'Tula','Kursk':'Kursk','Orel':'Orjol',
 'Tashkent':'Taschkent','Sevastopol':'Sewastopol','Simferopol':'Simferopol','Kherson':'Cherson','Mykolayiv':'Nikolajew',
 'Ashgabat':'Aschgabat','Yerevan':'Eriwan','Thessaloniki':'Saloniki','Tirana':'Tirana','Sofia':'Sofia',
 'Lagos':'Lagos','Dakar':'Dakar','Casablanca':'Casablanca','Rabat':'Rabat','Khartoum':'Khartum',
 'Addis Ababa':'Addis Abeba','Mogadishu':'Mogadischu','Nairobi':'Nairobi','Cape Town':'Kapstadt',
 'Johannesburg':'Johannesburg','Durban':'Durban','Montreal':'Montreal','Quebec':'Québec','New York':'New York',
 'Philadelphia':'Philadelphia','Chicago':'Chicago','Los Angeles':'Los Angeles','San Francisco':'San Francisco',
 'Honolulu':'Honolulu','Havana':'Havanna','Bogota':'Bogotá','Brasilia':'Brasília','Sao Paulo':'São Paulo',
 'Asuncion':'Asunción','San Jose':'San José','Sanaa':'Sanaa','Riyadh':'Riad','Kabul':'Kabul','Lhasa':'Lhasa',
 'Urumqi':'Ürümqi','Kathmandu':'Kathmandu','Ottawa':'Ottawa','Canberra':'Canberra','Pretoria':'Pretoria',
 'Wellington':'Wellington','Hamburg':'Hamburg','Frankfurt':'Frankfurt','Hanover':'Hannover','Dusseldorf':'Düsseldorf',
 'Dortmund':'Dortmund','Essen':'Essen','Leipzig':'Leipzig','Dresden':'Dresden','Stuttgart':'Stuttgart','Bremen':'Bremen',
 'Kiel':'Kiel','Graz':'Graz','Linz':'Linz','Salzburg':'Salzburg','Innsbruck':'Innsbruck','Zurich':'Zürich',
 'Geneva':'Genf','Bern':'Bern','Basel':'Basel','Luxembourg':'Luxemburg','Ankara':'Ankara','Oslo':'Oslo',
 'Bergen':'Bergen','Trondheim':'Drontheim','Stockholm':'Stockholm','Kiruna':'Kiruna','Narvik':'Narvik',
 'Sevilla':'Sevilla','Madrid':'Madrid','Porto':'Porto','Cork':'Cork','Dublin':'Dublin','Belfast':'Belfast',
 'Edinburgh':'Edinburgh','Glasgow':'Glasgow','Manchester':'Manchester','Birmingham':'Birmingham','Liverpool':'Liverpool',
 'Leeds':'Leeds','Newcastle':'Newcastle','Plymouth':'Plymouth','Bristol':'Bristol','Cardiff':'Cardiff',
 'Portsmouth':'Portsmouth','Southampton':'Southampton','Norwich':'Norwich','Aberdeen':'Aberdeen','Inverness':'Inverness',
 'Malta':'Malta','Valletta':'Malta','Palermo':'Palermo','Cagliari':'Cagliari','Bari':'Bari','Taranto':'Tarent',
 'Bologna':'Bologna','Trieste':'Triest','Ancona':'Ancona','Pescara':'Pescara','Reggio di Calabria':'Reggio Calabria',
 'Catania':'Catania','Messina':'Messina','Sassari':'Sassari','Ajaccio':'Ajaccio','Bastia':'Bastia','Nice':'Nizza',
 'Toulouse':'Toulouse','Dijon':'Dijon','Reims':'Reims','Rouen':'Rouen','Le Havre':'Le Havre','Calais':'Calais',
 'Cherbourg':'Cherbourg','Orleans':'Orléans','Limoges':'Limoges','Clermont-Ferrand':'Clermont-Ferrand',
 'Montpellier':'Montpellier','Grenoble':'Grenoble','Nancy':'Nancy','Mulhouse':'Mülhausen','Besancon':'Besançon',
}

# Besetztes China (Sept. 1939) – grobe Polygone in lon/lat
JAP_CHINA = [
 Polygon([(108.5,41.6),(112,43.2),(116,43.2),(118.2,42.4),(119.6,40.4),(121.5,39.5),(122.8,37.5),(120.8,35.8),(120.5,34.6),
          (121.9,31.6),(121.9,30.4),(120.6,30.2),(119.6,29.8),(118.0,29.6),(116.6,28.9),(115.6,28.2),(113.4,28.9),
          (112.6,29.8),(112.3,30.9),(113.2,31.9),(114.4,32.9),(114.6,34.0),(113.6,35.0),(111.8,35.2),(111.2,36.6),
          (111.0,38.4),(110.2,39.6),(108.5,41.6)]),
 Polygon([(112.6,22.3),(113.0,23.9),(113.9,23.7),(114.3,22.7),(113.6,22.1)]),
 box(108.4, 17.9, 111.3, 20.3),   # Hainan
]

def owner_override(tag, fname, lon, lat):
    p = Point(lon, lat)
    if fname == 'Czechoslovakia':
        if lon > 22.0: return 'HUN'                      # Karpato-Ukraine
        # Linie Hodonín – Ostrava trennt Mähren von der Slowakei
        side = (18.85 - 16.9) * (lat - 48.6) - (49.52 - 48.6) * (lon - 16.9)
        if side < 0: return 'SLK'
        return 'GER'
    if fname == 'Chinese warlords' and any(g.contains(p) for g in JAP_CHINA): return 'JAP'
    if fname == 'Morocco (France)' and lat > 34.7 and lon > -6.3 and lon < -2.0: return 'SPA'
    if fname == 'Lithuania' and lon < 21.6 and lat > 55.3: return 'GER'     # Memelland
    if fname == 'Poland' and abs(lon - 18.65) < 0.35 and abs(lat - 54.35) < 0.25: return 'GER'  # Danzig
    return tag

# ---------------------------------------------------------------- Rohdaten laden
feat = json.load(open(f'{RAW}/world_1938.geojson'))['features']
places = json.load(open(f'{RAW}/places.geojson'))['features']
regions = json.load(open(f'{RAW}/regions.geojson'))['features']

named = []
unnamed = []
for f in feat:
    nm = f['properties']['NAME']
    g = shape(f['geometry'])
    if not g.is_valid: g = g.buffer(0)
    if g.bounds[1] < -60 and g.bounds[3] < -55: continue  # Antarktis
    if nm is None: unnamed.append(g); continue
    if nm in SKIP: continue
    if nm not in OWN: print('UNBEKANNT', nm); continue
    named.append((nm, OWN[nm], g))

# unbenannte Inseln dem nächsten benannten Gebiet zuschlagen (mit Ausnahmen)
def island_owner(g):
    c = g.representative_point()
    if 130 < c.x < 170 and 4 < c.y < 21: return ('Mandatsinseln', 'JAP')
    if 154 < c.x < 163 and -12 < c.y < -4: return ('Salomonen', 'ENG' if c.x > 156.2 or c.y < -7 else 'AST')
    if -8 < c.x < -6 and 61 < c.y < 63: return ('Färöer', 'DEN')
    if 19 < c.x < 21 and 59.8 < c.y < 60.6: return ('Åland', 'FIN')
    best, bd = None, 1e9
    for nm, tag, ng in named:
        d = ng.distance(c)
        if d < bd: bd, best = d, (nm, tag)
    return best
extra = defaultdict(list)
for g in unnamed:
    if g.area > 500: continue
    nm, tag = island_owner(g)
    extra[(nm, tag)].append(g)
merged = defaultdict(list)
for nm, tag, g in named: merged[(nm, tag)].append(g)
for k, gs in extra.items(): merged[k].extend(gs)

# Simplify in lon/lat (≈ 3 km) – Grenzen bleiben brauchbar, Datei klein
features = []
for (nm, tag), gs in merged.items():
    g = unary_union(gs).simplify(0.03, preserve_topology=True)
    if g.is_empty: continue
    features.append((nm, tag, g))
print('Gebiete:', len(features))

# ---------------------------------------------------------------- Städte
cities = []
for f in places:
    p = f['properties']
    lon, lat = f['geometry']['coordinates'][:2]
    nm = p['nameascii'] or p['name']
    cities.append(dict(name=nm, lon=lon, lat=lat, pop=p['pop_max'] or 0, cap=p['adm0cap'], rank=p['scalerank']))
cities.sort(key=lambda c: -c['pop'])
city_pts = [Point(c['lon'], c['lat']) for c in cities]
city_tree = STRtree(city_pts)

def spacing(lon, lat, tag):
    """Provinzabstand in km je nach Weltregion."""
    if -11 <= lon <= 30 and 35 <= lat <= 71: d = 140
    elif 30 < lon <= 45 and 40 <= lat <= 70: d = 200     # westliche UdSSR
    elif tag == 'SOV': d = 520 if lat > 58 else 420
    elif 25 <= lon <= 62 and 12 <= lat <= 42: d = 330    # Nahost, Nordafrika-Ost
    elif -18 <= lon < 25 and 20 <= lat <= 38: d = 320    # Maghreb, Libyen
    elif 100 <= lon <= 146 and 18 <= lat <= 50: d = 270  # China-Küste, Japan, Korea, Mandschurei
    elif 66 <= lon <= 100 and 5 <= lat <= 36: d = 360    # Indien, Burma
    elif 92 <= lon <= 155 and -12 <= lat < 18: d = 380   # Südostasien
    elif -130 <= lon <= -60 and 24 <= lat <= 52: d = 400 # USA, Südkanada
    elif lat > 52 and lon < -50: d = 700                 # Nordkanada, Alaska
    else: d = 620                                        # Afrika, Südamerika, Australien, Rest
    return d

# ---------------------------------------------------------------- Provinzen erzeugen
provinces = []   # dict: name, tag, seed(lon,lat), geom (lon/lat), pop

def seeds_for(component, tag, fname):
    area = km2(component)
    c = component.representative_point()
    d = spacing(c.x, c.y, tag)
    seeds = []
    idx = city_tree.query(component)
    cand = sorted((cities[i] for i in idx if component.contains(city_pts[i])), key=lambda c: (-c['cap'], -c['pop']))
    for ct in cand:
        if all(hav(ct['lon'], ct['lat'], s['lon'], s['lat']) >= d * 0.8 for s in seeds):
            seeds.append(dict(name=ct['name'], lon=ct['lon'], lat=ct['lat'], pop=ct['pop']))
    # Lücken füllen
    minx, miny, maxx, maxy = component.bounds
    step = d / 111.0 / 2.0
    y = miny + step / 2
    while y < maxy:
        x = minx + step / 2
        sx = step / max(0.2, math.cos(math.radians(y)))
        while x < maxx:
            if component.contains(Point(x, y)):
                if not seeds or min(hav(x, y, s['lon'], s['lat']) for s in seeds) > d * 1.05:
                    # Name: nächste (auch kleine) Stadt in der Nähe, sonst Gebietsname
                    nm = None
                    for i in city_tree.query(Point(x, y).buffer(d / 111.0 * 0.6)):
                        ct = cities[i]
                        if component.contains(city_pts[i]) and all(s['name'] != ct['name'] for s in seeds):
                            nm = ct['name']; break
                    seeds.append(dict(name=nm, lon=x, lat=y, pop=0, synth=True))
            x += sx
        y += step
    if not seeds:
        p = polylabel(component, 0.01) if component.geom_type == 'Polygon' else component.representative_point()
        seeds.append(dict(name=None, lon=p.x, lat=p.y, pop=0, synth=True))
    return seeds

small_parts = []  # (tag, geom) – kleine Inseln, später angehängt
for fname, tag, g in features:
    comps = list(g.geoms) if g.geom_type == 'MultiPolygon' else [g]
    for comp in comps:
        a = km2(comp)
        if a < 2500:
            small_parts.append((fname, tag, comp, a)); continue
        seeds = seeds_for(comp, tag, fname)
        if len(seeds) == 1:
            cells = [comp]
        else:
            pc = proj_geom(comp)
            pts = MultiPoint([proj(s['lon'], s['lat']) for s in seeds])
            vor = shapely.voronoi_polygons(pts, extend_to=pc.envelope.buffer(50))
            cells = [None] * len(seeds)
            for cell in vor.geoms:
                for i, s in enumerate(seeds):
                    if cells[i] is None and cell.contains(Point(proj(s['lon'], s['lat']))):
                        cells[i] = cell; break
            inv = lambda a: np.array([((x / W) * 360 - 180, inv_miller(y)) for x, y in a])
            cells = [shapely.transform(c.intersection(pc), inv) if c is not None else None for c in cells]
        for s, cell in zip(seeds, cells):
            if cell is None or cell.is_empty: continue
            cell = cell.buffer(0)
            # Mehrteilige Zelle: nur Teil mit dem Keim behalten, Rest dem Nachbarn geben (später)
            if cell.geom_type != 'Polygon':
                parts = [p for p in getattr(cell, 'geoms', [cell]) if p.geom_type == 'Polygon']
                if not parts: continue
                main = max(parts, key=lambda p: (p.distance(Point(s['lon'], s['lat'])) < 1e-6, p.area))
                for p in parts:
                    if p is not main and km2(p) > 300: small_parts.append((fname, tag, p, km2(p)))
                cell = main
            provinces.append(dict(name=s['name'], tag=owner_override(tag, fname, s['lon'], s['lat']),
                                  fname=fname, lon=s['lon'], lat=s['lat'], geom=cell, pop=s['pop'],
                                  synth=s.get('synth', False)))
    print(f'{fname:30s} {tag}  Provinzen bisher {len(provinces)}')

# ---------------------------------------------------------------- kleine Inseln
print('kleine Teile:', len(small_parts))
ptree_geoms = [p['geom'] for p in provinces]
ptree = STRtree(ptree_geoms)
for fname, tag, g, a in small_parts:
    c = g.representative_point()
    best, bd = None, 1e9
    for i in ptree.query(c.buffer(2.5)):
        pr = provinces[i]
        if pr['tag'] != owner_override(tag, fname, c.x, c.y): continue
        d = pr['geom'].distance(g)
        if d < bd: bd, best = d, pr
    if best is not None and bd < 1.8:
        best.setdefault('extra', []).append(g)
    elif a > 60:
        nm = None
        for i in city_tree.query(g.buffer(0.05)):
            nm = cities[i]['name']; break
        provinces.append(dict(name=nm or FNAME_DE.get(fname, NAMES.get(OWN.get(fname, ''), fname)), tag=owner_override(tag, fname, c.x, c.y), fname=fname,
                              lon=c.x, lat=c.y, geom=g, pop=0, synth=nm is None, small=True))
for p in provinces:
    if 'extra' in p:
        p['geom'] = unary_union([p['geom']] + p.pop('extra'))
print('Provinzen:', len(provinces))

# ---------------------------------------------------------------- Namen
COMPASS = ['Ost', 'Nordost', 'Nord', 'Nordwest', 'West', 'Südwest', 'Süd', 'Südost']
by_f = defaultdict(list)
for p in provinces: by_f[p['fname']].append(p)
for fname, ps in by_f.items():
    cx = sum(p['lon'] for p in ps) / len(ps); cy = sum(p['lat'] for p in ps) / len(ps)
    for p in ps:
        if p['name']: continue
        ang = math.degrees(math.atan2(p['lat'] - cy, p['lon'] - cx)) % 360
        p['name'] = f"{FNAME_DE.get(fname, NAMES.get(OWN.get(fname, ''), fname))}-{COMPASS[int(((ang + 22.5) % 360) // 45)]}"
seen = defaultdict(int)
for p in provinces:
    p['name'] = RENAME.get(p['name'], p['name'])
for p in provinces:
    seen[p['name']] += 1
cnt = defaultdict(int)
for p in provinces:
    if seen[p['name']] > 1:
        cnt[p['name']] += 1
        if cnt[p['name']] > 1: p['name'] = f"{p['name']} {['', '', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'][min(10, cnt[p['name']])]}"

# ---------------------------------------------------------------- Projektion der Provinzen
for i, p in enumerate(provinces):
    p['id'] = i
    p['pg'] = proj_geom(p['geom']).buffer(0)
    p['x'], p['y'] = proj(p['lon'], p['lat'])
    if not p['pg'].contains(Point(p['x'], p['y'])):
        big = max(p['pg'].geoms, key=lambda g: g.area) if p['pg'].geom_type == 'MultiPolygon' else p['pg']
        lp = polylabel(big, 0.5)
        p['x'], p['y'] = lp.x, lp.y

# ---------------------------------------------------------------- Landnachbarn
pt = STRtree([p['pg'] for p in provinces])
adj = defaultdict(dict)
def link(a, b, kind):
    if a == b: return
    km = hav(provinces[a]['lon'], provinces[a]['lat'], provinces[b]['lon'], provinces[b]['lat'])
    adj[a][b] = (km, kind); adj[b][a] = (km, kind)
for i, p in enumerate(provinces):
    for j in pt.query(p['pg'].buffer(1.6)):
        if j <= i: continue
        q = provinces[j]
        d = p['pg'].distance(q['pg'])
        if d < 0.6:
            shared = p['pg'].boundary.intersection(q['pg'].buffer(0.7)).length
            if shared > 1.2: link(i, j, 0)
            elif d < 0.3: link(i, j, 1)
        elif d < 1.5:
            link(i, j, 1)

STRAITS = [((12.57, 55.68), (13.0, 55.6)), ((11.6, 55.4), (10.4, 55.3)), ((10.4, 55.3), (9.6, 55.5)),
           ((-5.4, 36.4), (-5.3, 35.6)), ((140.7, 41.2), (141.0, 42.5)), ((133.9, 34.3), (133.8, 33.8)),
           ((105.6, -5.4), (106.4, -6.2)), ((9.2, 41.5), (9.2, 40.9)), ((-57, 51.3), (-57.0, 51.6)),
           ((79.9, 9.3), (80.4, 8.6)), ((29.0, 41.0), (29.2, 40.9)), ((26.4, 40.2), (26.4, 40.0)),
           ((36.5, 45.3), (36.7, 45.2)), ((15.6, 38.25), (15.55, 38.0)), ((141.9, 46.5), (140.5, 49.0)),
           ((-5.6, 50.1), (-5.6, 50.1))]
def prov_at(lon, lat):
    pp = Point(proj(lon, lat))
    best, bd = None, 1e9
    for j in pt.query(pp.buffer(15)):
        d = provinces[j]['pg'].distance(pp)
        if d < bd: bd, best = d, j
    return best
for a, b in STRAITS:
    pa, pb = prov_at(*a), prov_at(*b)
    if pa is not None and pb is not None and pa != pb and pb not in adj[pa]:
        link(pa, pb, 1); print('Meerenge', provinces[pa]['name'], '-', provinces[pb]['name'])

# ---------------------------------------------------------------- Meereszonen
SEAS = [
 ('Nordsee', 3.5, 56), ('Ärmelkanal', -2.5, 49.9), ('Irische See', -5.2, 53.6), ('Skagerrak', 9.5, 57.9),
 ('Südliche Ostsee', 16.5, 55.1), ('Mittlere Ostsee', 19.8, 57.9), ('Bottnischer Meerbusen', 20.6, 62.5),
 ('Finnischer Meerbusen', 26.0, 59.8), ('Norwegische See', 3, 66), ('Barentssee', 40, 72.5),
 ('Grönlandsee', -8, 74), ('Dänemarkstraße', -30, 65), ('Nordatlantik', -32, 53), ('Westliche Zufahrten', -14, 52),
 ('Biskaya', -5, 45.5), ('Azoren', -28, 38), ('Mittelatlantik', -42, 26), ('Kanaren', -18, 28),
 ('Golf von Guinea', 2, 0), ('Südatlantik', -15, -22), ('Kap der Guten Hoffnung', 17, -39),
 ('Brasilianische Küste', -31, -9), ('Argentinisches Becken', -52, -42), ('Neufundlandbank', -50, 44),
 ('US-Ostküste', -70, 36), ('Karibik', -75, 15), ('Golf von Mexiko', -90, 25), ('Hudsonbucht', -85, 60),
 ('Labradorsee', -54, 58), ('Alboransee', -3, 36.1), ('Westliches Mittelmeer', 5, 39),
 ('Tyrrhenisches Meer', 12, 40), ('Adria', 15.5, 43), ('Straße von Sizilien', 14.0, 35.0), ('Ionisches Meer', 19.0, 37),
 ('Ägäis', 25, 38.5), ('Östliches Mittelmeer', 31, 33.8), ('Schwarzes Meer', 34, 43.3), ('Kaspisches Meer', 51, 42),
 ('Rotes Meer', 38, 20), ('Golf von Aden', 49, 12.8), ('Persischer Golf', 51.5, 27), ('Arabisches Meer', 63, 15),
 ('Golf von Bengalen', 88, 14), ('Westlicher Indischer Ozean', 57, -8), ('Straße von Mosambik', 41.5, -18),
 ('Zentraler Indischer Ozean', 80, -12), ('Östlicher Indischer Ozean', 103, -25), ('Südlicher Indischer Ozean', 70, -42),
 ('Andamanensee', 96, 9), ('Große Australische Bucht', 130, -39), ('Südchinesisches Meer', 113, 13),
 ('Javasee', 110, -5), ('Molukkensee', 125, 0), ('Arafurasee', 135, -9.5), ('Korallenmeer', 155, -17),
 ('Tasmansee', 160, -38), ('Ostchinesisches Meer', 125, 29), ('Gelbes Meer', 122.5, 36), ('Japanisches Meer', 135, 40.5),
 ('Ochotskisches Meer', 148, 54), ('Philippinensee', 132, 18), ('Beringmeer', 176, 58), ('Nordwestpazifik', 158, 38),
 ('Marianen', 150, 12), ('Salomonensee', 158, -6.5), ('Hawaii', -157, 21), ('Nordostpazifik', -150, 42),
 ('Golf von Alaska', -145, 56), ('Kalifornische Küste', -125, 32), ('Mexikanische Pazifikküste', -105, 12),
 ('Fidschi', 176, -21), ('Polynesien', -150, -15), ('Südostpazifik', -100, -22), ('Golf von Panama', -85, 3),
 ('Chilenische Küste', -80, -38), ('Kap Hoorn', -65, -57), ('Karasee', 70, 75), ('Laptewsee', 125, 76),
 ('Ostsibirische See', 165, 72), ('Beaufortsee', -140, 72), ('Kanadisches Eismeer', -128, 74), ('Baffinbucht', -64, 72),
 ('Zentralpazifik', -175, 5), ('Marshallinseln', 170, 8),
]
WRAP = [('Beringmeer', 'Golf von Alaska'), ('Nordwestpazifik', 'Nordostpazifik'), ('Fidschi', 'Polynesien'),
        ('Ostsibirische See', 'Beaufortsee'), ('Marshallinseln', 'Zentralpazifik'), ('Beringmeer', 'Nordostpazifik')]
LAKES = {'Kaspisches Meer'}

land_p = unary_union([p['pg'] for p in provinces])
sea_pts = []
for nm, lon, lat in SEAS:
    x, y = proj(lon, lat)
    if land_p.contains(Point(x, y)): print('WARNUNG Meer auf Land:', nm)
    sea_pts.append((x, y))
vor = shapely.voronoi_polygons(MultiPoint(sea_pts), extend_to=box(-200, -200, W + 200, H + 200))
frame = box(0, 0, W, H)
seas = []
for k, (nm, lon, lat) in enumerate(SEAS):
    x, y = sea_pts[k]
    cell = next(c for c in vor.geoms if c.contains(Point(x, y)))
    seas.append(dict(id=k, name=nm, lon=lon, lat=lat, x=x, y=y, geom=cell.intersection(frame)))
sadj = defaultdict(dict)
land_buf = land_p.buffer(0.8)
for a in seas:
    for b in seas:
        if b['id'] <= a['id']: continue
        e = a['geom'].intersection(b['geom'])
        if e.is_empty or e.length < 0.5: continue
        water = e.difference(land_buf)
        if water.length > 4 and a['name'] not in LAKES and b['name'] not in LAKES:
            km = hav(a['lon'], a['lat'], b['lon'], b['lat'])
            sadj[a['id']][b['id']] = km; sadj[b['id']][a['id']] = km
sid = {s['name']: s['id'] for s in seas}
for a, b in WRAP:
    km = hav(seas[sid[a]]['lon'], seas[sid[a]]['lat'], seas[sid[b]]['lon'], seas[sid[b]]['lat'])
    sadj[sid[a]][sid[b]] = km; sadj[sid[b]][sid[a]] = km

# Küsten: Provinzrand ohne Landnachbarn
stree = STRtree([s['geom'] for s in seas])
coast = defaultdict(set)
for i, p in enumerate(provinces):
    nb = [provinces[j]['pg'] for j in adj[i]] + [provinces[j]['pg'] for j in pt.query(p['pg'].buffer(1)) if j != i]
    rim = p['pg'].boundary
    if nb: rim = rim.difference(unary_union(nb).buffer(0.9))
    if rim.length < 1.0: continue
    for k in stree.query(rim):
        if rim.intersection(seas[k]['geom']).length > 0.8:
            coast[i].add(k)
    if not coast[i]:   # Rand liegt komplett in einer Zelle, die query nicht fand
        k = min(range(len(seas)), key=lambda k: seas[k]['geom'].distance(rim))
        coast[i].add(k)
seacoast = defaultdict(list)
for i, ks in coast.items():
    for k in ks: seacoast[k].append(i)
for s in seas:
    if not seacoast[s['id']] and not sadj[s['id']]: print('WARNUNG isolierte Zone', s['name'])

# ---------------------------------------------------------------- Gelände
reg = [(f['properties']['FEATURECLA'], f['properties']['NAME'], shape(f['geometry']).buffer(0)) for f in regions]
mtn = unary_union([g for c, n, g in reg if c == 'Range/mtn' and g.bounds[1] > -60])
des = unary_union([g for c, n, g in reg if c == 'Desert' and n not in ('PUNJAB', 'CAATINGAS')])
JUNGLE = [box(-79, -14, -48, 6), box(9, -6, 30, 5), box(95, -9, 141, 8), box(-92, 7, -77, 17), box(141, -10, 152, -2)]
FOREST = [box(28, 56, 140, 67), box(-130, 48, -60, 62), box(12, 59, 31, 68), box(23, 51, 32, 56)]
MARSH = [box(24, 51.2, 30.5, 52.6)]
for p in provinces:
    g = p['geom']; a = max(g.area, 1e-9); c = Point(p['lon'], p['lat'])
    t = 'p'
    if g.intersection(mtn).area / a > 0.33: t = 'm'
    elif g.intersection(des).area / a > 0.4: t = 'd'
    elif any(b.contains(c) for b in MARSH): t = 's'
    elif any(b.contains(c) for b in JUNGLE): t = 'j'
    elif any(b.contains(c) for b in FOREST): t = 'f'
    if p['pop'] > 4_000_000: t = 'u'
    p['terrain'] = t

# ---------------------------------------------------------------- Bevölkerung (grobe Schätzung 1939, in Tsd.)
def region_factor(lon, lat, tag):
    if tag == 'JAP' and lon > 128: return 0.55, 180
    if -11 <= lon <= 30 and 35 <= lat <= 71: return 0.55, 75
    if tag == 'SOV': return (0.5, 30) if lon < 45 else (0.45, 3)
    if tag in ('USA', 'CAN'): return 0.32, 12 if lat < 50 else 0.3
    if tag in ('CHI', 'JAP'): return 0.3, 90
    if 66 <= lon <= 100 and 5 <= lat <= 36: return 0.25, 90
    if -120 <= lon <= -30: return 0.15, 6
    if 92 <= lon <= 155 and -12 <= lat <= 20: return 0.25, 30
    if tag in ('AST', 'NZL'): return 0.4, 1
    if 25 <= lon <= 65 and 12 <= lat <= 45: return 0.15, 10
    return 0.08, 8
for p in provinces:
    f, dens = region_factor(p['lon'], p['lat'], p['tag'])
    urb = 0
    for i in city_tree.query(p['geom']):
        if p['geom'].contains(city_pts[i]): urb += cities[i]['pop']
    p['popk'] = round((urb * f) / 1000 + km2(p['geom']) * dens / 1000)
    p['urb'] = urb

# ---------------------------------------------------------------- Rohstoffe
OIL = [(26.0, 44.95, 8), (49.9, 40.4, 14), (45.7, 43.3, 4), (40.1, 44.6, 3), (53, 47, 2), (-97, 31, 14), (-97.5, 35.5, 8),
       (-119, 35.4, 8), (-92, 30.5, 4), (-71.6, 10.6, 10), (-61.4, 10.4, 2), (-97.9, 22.2, 4), (48.3, 30.3, 8), (44.4, 35.5, 5),
       (50, 26.3, 2), (104.7, -2.9, 6), (116.8, -1.2, 4), (94.9, 20.4, 2), (114, 4.4, 2), (16.7, 48.5, 1), (23.4, 49.3, 1),
       (-74, 7, 2), (-81.3, -4.6, 1), (-67.5, -45.9, 1), (33, 28.5, 1), (139, 37.9, 1), (143, 53, 1), (-114, 50.6, 1),
       (56, 53.5, 2)]
STEEL = [(7.0, 51.45, 10), (7.0, 49.25, 3), (18.7, 50.3, 3), (19.0, 50.26, 3), (6.1, 49.3, 6), (5.5, 50.6, 4), (6.0, 49.5, 2),
         (20.2, 67.85, 8), (15, 60, 2), (-1.9, 52.5, 4), (-1.5, 53.4, 4), (-3.5, 51.6, 3), (-4.2, 55.85, 2), (-1.2, 54.6, 3),
         (3.1, 50.4, 3), (-2.9, 43.25, 3), (14.9, 47.5, 2), (18.3, 49.8, 3), (10.3, 42.8, 1), (7.3, 45.7, 1), (37.8, 48.0, 8),
         (33.4, 47.9, 6), (59, 53.4, 6), (87.1, 53.75, 5), (37.6, 54.2, 2), (73.1, 49.8, 2), (-80, 40.44, 12), (-87.3, 41.6, 8),
         (-92.5, 47.5, 6), (-86.8, 33.5, 4), (-81.7, 41.5, 4), (-60.2, 46.1, 2), (-79.9, 43.25, 2), (130.8, 33.88, 4),
         (141.9, 39.3, 1), (141, 42.3, 1), (123, 41.1, 5), (123.9, 41.85, 3), (125.7, 39, 1), (114.9, 30.1, 2), (86.2, 22.8, 4),
         (151.8, -32.9, 3), (137.1, -32.7, 2), (28.2, -25.75, 2), (-43.9, -19.9, 2), (-71.3, -29.9, 1), (8.0, 35.4, 2),
         (-1.0, 34.8, 1), (37.5, 47.1, 2), (30.3, 59.9, 1), (44, 56.3, 1), (60.6, 56.8, 3), (61.4, 55.2, 3), (20.8, 48.1, 1),
         (21.9, 45.3, 1), (17.9, 44.2, 1), (32.6, 41.2, 1), (-100.3, 25.7, 1), (121, 14.5, 1), (12.5, 55.7, 0)]
for p in provinces: p['oil'] = 0; p['steel'] = 0
for lon, lat, v in OIL:
    j = prov_at(lon, lat)
    if j is not None: provinces[j]['oil'] += v
for lon, lat, v in STEEL:
    j = prov_at(lon, lat)
    if j is not None: provinces[j]['steel'] += v

# ---------------------------------------------------------------- Hauptstädte & Siegpunkte
caps = {}
for tag, cname in CAPITALS.items():
    for c in cities:
        if c['name'] == cname:
            j = prov_at(c['lon'], c['lat'])
            if j is not None and provinces[j]['tag'] == tag:
                caps[tag] = j; break
for tag in set(p['tag'] for p in provinces):
    if tag not in caps:
        own = [p for p in provinces if p['tag'] == tag]
        caps[tag] = max(own, key=lambda p: (p['urb'], p['popk']))['id']
        print('Hauptstadt geschätzt', tag, provinces[caps[tag]]['name'])
for p in provinces:
    u = p['urb']
    p['vp'] = 15 if u > 3e6 else 8 if u > 1e6 else 4 if u > 3e5 else 1
for tag, j in caps.items():
    provinces[j]['vp'] = 30 if tag in ('GER', 'ENG', 'FRA', 'SOV', 'USA', 'JAP', 'ITA') else 10
    provinces[j]['terrain'] = 'u' if provinces[j]['urb'] > 6e5 else provinces[j]['terrain']

# ---------------------------------------------------------------- Ausgabe
Q = 4  # Koordinaten ×4, delta-kodiert
def enc_ring(coords):
    out, px, py = [], 0, 0
    for x, y in coords[:-1]:
        ix, iy = round(x * Q), round(y * Q)
        if out and ix == px and iy == py: continue
        out += [ix - px, iy - py]; px, py = ix, iy
    return out
def enc_geom(g):
    polys = list(g.geoms) if g.geom_type == 'MultiPolygon' else [g] if g.geom_type == 'Polygon' else \
        [x for x in getattr(g, 'geoms', []) if x.geom_type == 'Polygon']
    rings = []
    for pg in polys:
        if pg.area < 0.02: continue
        rings.append(enc_ring(pg.exterior.coords))
        for h in pg.interiors:
            if Polygon(h).area > 0.5: rings.append(enc_ring(h.coords))
    return [r for r in rings if len(r) >= 6]

out = dict(w=W, h=round(H, 1), q=Q, provs=[], seas=[], nations={})
for p in provinces:
    pg = p['pg'].simplify(0.35, preserve_topology=True)
    out['provs'].append(dict(
        n=p['name'], o=p['tag'], x=round(p['x'], 1), y=round(p['y'], 1), lon=round(p['lon'], 2), lat=round(p['lat'], 2),
        r=enc_geom(pg), t=p['terrain'], pop=p['popk'], oil=p['oil'], st=p['steel'], vp=p['vp'],
        a=[[int(j), round(km), k] for j, (km, k) in sorted(adj[p['id']].items())],
        s=sorted(int(k) for k in coast.get(p['id'], [])), sm=1 if p.get('small') or km2(p['geom']) < 2500 else 0))
for s in seas:
    out['seas'].append(dict(n=s['name'], x=round(s['x'], 1), y=round(s['y'], 1), lon=s['lon'], lat=s['lat'],
                            r=enc_geom(s['geom'].simplify(0.5)), a=[[int(j), round(km)] for j, km in sorted(sadj[s['id']].items())],
                            c=sorted(int(i) for i in seacoast[s['id']])))
for tag in sorted(set(p['tag'] for p in provinces)):
    out['nations'][tag] = dict(n=NAMES.get(tag, tag), cap=int(caps[tag]))
json.dump(out, open(OUT, 'w'), ensure_ascii=False, separators=(',', ':'))

from collections import Counter
cnt = Counter(p['tag'] for p in provinces)
print('Provinzen je Land:', cnt.most_common(30))
print('ohne Nachbarn:', [p['name'] for p in provinces if not adj[p['id']] and not coast.get(p['id'])][:30])
import os; print('Größe', os.path.getsize(OUT) // 1024, 'KB')
