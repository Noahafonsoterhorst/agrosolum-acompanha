"""Monta agrofit.json (soja, milho e feijão) a partir do CSV oficial de produtos formulados do Agrofit/MAPA.

Uso:  python3 -I _fonte/agrofit/build_agrofit.py CAMINHO/agrofitprodutosformulados.csv agrofit.json
CSV: https://dados.agricultura.gov.br/dataset/6c913699-e82e-4da3-a0a1-fb6c431e367f/resource/d30b30d7-e256-484e-9ab8-cd40974e1238/download/agrofitprodutosformulados.csv
(UTF-8, separador ";", ~400 MB; o Rafael baixa no navegador, porque o ambiente do Claude não acessa o site do governo).

Formato de saída (lido por index.html, funções prepAG/agrofit):
  p: lista de produtos [registro, [marcas], formulação, ingrediente ativo limpo, classe, tox curta, ambiental curta, titular, {IRAC|FRAC|HRAC: [grupos]}]
  a: {"Soja"|"Milho"|"Feijão": [[nome científico, [nomes comuns], [pid*4 + flag], nº de produtos específicos]]}
     flag 0 = registro na cultura, 1 = cultura OGM, 2 = "Todas as culturas".
Os grupos IRAC/FRAC/HRAC são SUGERIDOS a partir do ingrediente ativo (o Agrofit não traz essa informação);
o app mostra "sugerido, confira na bula".
"""
import csv, sys, re, json, collections, unicodedata, datetime
csv.field_size_limit(10**9)

def norm(s): return unicodedata.normalize("NFD", s or "").encode("ascii", "ignore").decode().lower().strip()

IRAC = {
 "acefato":"1B","clorpirifos":"1B","malationa":"1B","profenofos":"1B","dimetoato":"1B","fenitrotiona":"1B","metidationa":"1B","triclorfom":"1B","diazinona":"1B","terbufos":"1B","forato":"1B","pirimifos":"1B",
 "metomil":"1A","carbossulfano":"1A","tiodicarbe":"1A","carbofurano":"1A","carbaril":"1A","benfuracarbe":"1A",
 "fipronil":"2B","etiprole":"2B",
 "lambda-cialotrina":"3A","gama-cialotrina":"3A","bifentrina":"3A","cipermetrina":"3A","alfa-cipermetrina":"3A","zeta-cipermetrina":"3A","beta-cipermetrina":"3A","deltametrina":"3A","beta-ciflutrina":"3A","ciflutrina":"3A","esfenvalerato":"3A","fenvalerato":"3A","permetrina":"3A","fenpropatrina":"3A","etofenproxi":"3A","teflutrina":"3A","tralometrina":"3A","acrinatrina":"3A",
 "imidacloprido":"4A","tiametoxam":"4A","acetamiprido":"4A","clotianidina":"4A","dinotefuram":"4A","tiacloprido":"4A","nitenpiram":"4A",
 "sulfoxaflor":"4C","flupiradifurona":"4D","triflumezopirim":"4E","dicloromezotiaz":"4E",
 "espinosade":"5","espinetoram":"5",
 "abamectina":"6","benzoato de emamectina":"6","emamectina":"6","milbemectina":"6",
 "piriproxifem":"7C","fenoxicarbe":"7B",
 "pimetrozina":"9B","afidopiropeno":"9D","flonicamida":"29",
 "hexitiazoxi":"10A","etoxazol":"10B",
 "bacillus thuringiensis":"11A",
 "diafentiurom":"12A","propargito":"12C",
 "clorfenapir":"13",
 "lufenurom":"15","novalurom":"15","teflubenzurom":"15","triflumurom":"15","diflubenzurom":"15","flufenoxurom":"15","clorfluazurom":"15","noviflumurom":"15",
 "buprofezina":"16","ciromazina":"17",
 "metoxifenozida":"18","tebufenozida":"18","cromafenozida":"18",
 "fenpiroximato":"21A","piridabem":"21A","tebufenpirade":"21A","fenazaquim":"21A",
 "indoxacarbe":"22A","metaflumizona":"22B",
 "espiromesifeno":"23","espirotetramato":"23","espirodiclofeno":"23","espiropidiona":"23",
 "ciflumetofem":"25A","bifenazato":"20D",
 "clorantraniliprole":"28","flubendiamida":"28","ciantraniliprole":"28","ciclaniliprole":"28","tetraniliprole":"28",
 "broflanilida":"30","fluxametamida":"30","isocicloseram":"30",
 "fosfeto":"24A","fosfina":"24A",
 "baculovirus":"31","nucleopoliedrovirus":"31",
 "azadiractina":"UN",
}
FRAC = {
 "carbendazim":"1","tiofanato":"1","tiabendazol":"1","benomil":"1",
 "iprodiona":"2","procimidona":"2",
 "tebuconazol":"3","ciproconazol":"3","epoxiconazol":"3","protioconazol":"3","difenoconazol":"3","flutriafol":"3","propiconazol":"3","metconazol":"3","tetraconazol":"3","triticonazol":"3","mefentrifluconazol":"3","ipconazol":"3","triadimenol":"3","hexaconazol":"3","miclobutanil":"3","fluquinconazol":"3","bromuconazol":"3","flusilazol":"3","imibenconazol":"3","procloraz":"3","triflumizol":"3","fenarimol":"3",
 "metalaxil":"4","metalaxil-m":"4",
 "fenpropimorfe":"5","fenpropidina":"5","espiroxamina":"5",
 "fluxapiroxade":"7","bixafem":"7","boscalida":"7","benzovindiflupir":"7","fluopiram":"7","pidiflumetofem":"7","impirfluxam":"7","fluindapir":"7","carboxina":"7","penflufeno":"7","sedaxano":"7","isopirazam":"7","pentiopirade":"7","flutolanil":"7","tifluzamida":"7","fluxapiroxad":"7","inpirfluxam":"7","isoflucipram":"7",
 "benzovindiflupyr":"7","pidiflumetofen":"7","fluindapyr":"7","ciclobutrifluram":"7",
 "pirimetanil":"9","ciprodinil":"9",
 "azoxistrobina":"11","piraclostrobina":"11","trifloxistrobina":"11","picoxistrobina":"11","metominostrobina":"11","metominostrobin":"11","fluoxastrobina":"11","cresoxim":"11","famoxadona":"11","fenamidona":"11","mandestrobina":"11",
 "fludioxonil":"12","tolclofos":"14","pencicurom":"20","ciazofamida":"21","amisulbrom":"21",
 "zoxamida":"22","cimoxanil":"27","fluazinam":"29","fentina":"30",
 "fosetil":"P07","fosfito":"P07","acibenzolar":"P01",
 "dimetomorfe":"40","mandipropamida":"40","iprovalicarbe":"40","bentiavalicarbe":"40",
 "fluopicolida":"43","ametoctradina":"45","oxatiapiprolina":"49","metrafenona":"50","ciflufenamida":"U06",
 "fenexamida":"17","fenpirazamina":"17",
 "oxicloreto de cobre":"M01","hidroxido de cobre":"M01","oxido cuproso":"M01","sulfato de cobre":"M01","cobre":"M01",
 "enxofre":"M02","mancozebe":"M03","metiram":"M03","propinebe":"M03","tiram":"M03","zinebe":"M03","ziram":"M03",
 "captana":"M04","folpete":"M04","clorotalonil":"M05","ditianona":"M09",
 "kasugamicina":"24","casugamicina":"24","estreptomicina":"25","oxitetraciclina":"41",
}
HRAC = {
 "haloxifope":"1","cletodim":"1","setoxidim":"1","quizalofope":"1","fluazifope":"1","fenoxaprope":"1","cialofope":"1","tepraloxidim":"1","propaquizafope":"1","clodinafope":"1","pinoxadem":"1",
 "imazetapir":"2","imazapique":"2","imazapir":"2","imazamox":"2","imazaquim":"2","clorimurom":"2","metsulfurom":"2","nicossulfurom":"2","diclosulam":"2","cloransulam":"2","flumetsulam":"2","iodosulfurom":"2","foramsulfurom":"2","halossulfurom":"2","trifloxissulfurom":"2","rimsulfurom":"2","piritiobaque":"2","bispiribaque":"2","penoxsulam":"2","piroxsulam":"2","tiencarbazona":"2","propoxicarbazona":"2","triassulfurom":"2","etoxissulfurom":"2","sulfometurom":"2","flazassulfurom":"2","florasulam":"2",
 "trifluralina":"3","pendimetalina":"3","orizalina":"3",
 "2,4-d":"4","dicamba":"4","triclopir":"4","fluroxipir":"4","picloram":"4","aminopiralide":"4","clopiralide":"4","quincloraque":"4","halauxifeno":"4","florpirauxifeno":"4","mcpa":"4","2,4-db":"4",
 "atrazina":"5","simazina":"5","ametrina":"5","metribuzim":"5","diurom":"5","linurom":"5","tebutiurom":"5","terbutilazina":"5","prometrina":"5","amicarbazona":"5","hexazinona":"5","bromacila":"5","terbutrina":"5","propanil":"5","fluometurom":"5","isoproturom":"5",
 "bentazona":"6",
 "glifosato":"9","glufosinato":"10",
 "diflufenicam":"12","flurocloridona":"12","norflurazom":"12","picolinafem":"12",
 "clomazona":"13","bixlozona":"13",
 "flumioxazina":"14","saflufenacil":"14","sulfentrazona":"14","fomesafem":"14","lactofem":"14","carfentrazona":"14","oxifluorfem":"14","flumiclorace":"14","trifludimoxazina":"14","piraflufem":"14","tiafenacil":"14","acifluorfem":"14","oxadiazona":"14","oxadiargil":"14","butafenacil":"14","fluazolato":"14","flutiacete":"14","epirifenacil":"14",
 "s-metolacloro":"15","metolacloro":"15","acetocloro":"15","alacloro":"15","dimetenamida":"15","piroxassulfona":"15","flufenacete":"15","butacloro":"15","pretilacloro":"15","anilofos":"15",
 "mesotriona":"27","tembotriona":"27","topramezona":"27","isoxaflutol":"27","biciclopirona":"27","tolpiralato":"27","tolpiralate":"27","fenquinotriona":"27","benzobiciclom":"27",
 "paraquate":"22","diquate":"22","dicloreto de paraquate":"22","dibrometo de diquate":"22",
 "indaziflam":"29","isoxabem":"29","cinmetilina":"30","asulam":"18","msma":"0",
}

def lookup(tab, nome):
    n = norm(nome); best = ""
    for k in tab:
        kk = norm(k)
        if (n == kk or n.startswith(kk)) and len(kk) > len(best): best = kk
    if not best: return None
    for k, v in tab.items():
        if norm(k) == best: return v

def grupos(ia, classe):
    c = norm(classe); tabs = []
    if "herbic" in c: tabs.append(("HRAC", HRAC))
    if "fungic" in c or "bacteric" in c: tabs.append(("FRAC", FRAC))
    if any(x in c for x in ["insetic", "acaric", "cupinic", "formic", "nematic"]): tabs.append(("IRAC", IRAC))
    if not tabs: tabs = [("IRAC", IRAC), ("FRAC", FRAC), ("HRAC", HRAC)]
    out, falt = {}, []
    for part in ia.split("+"):
        nome = part.split("(")[0].strip()
        if not nome: continue
        for sig, tab in tabs:
            g = lookup(tab, nome)
            if g:
                out.setdefault(sig, [])
                if g not in out[sig]: out[sig].append(g)
                break
        else:
            falt.append(nome)
    return out, falt

def limpa_ia(ia):
    partes = []
    for part in ia.split("+"):
        nome = part.split("(")[0].strip()
        conc = re.findall(r"\(([^()]*\d[^()]*(?:g|L|%|UFC|esporos|OB|conídios|células|ml|mL)[^()]*)\)", part)
        partes.append(nome + (f" {conc[-1].strip()}" if conc else ""))
    return " + ".join(p for p in partes if p)

def limpa_comum(s):
    out, vistos = [], set()
    for x in s.split(";"):
        n = re.sub(r"\(\d+\)", "", x).replace('"', "").strip()
        if n and n.strip("- ") and norm(n) not in vistos:
            vistos.add(norm(n)); out.append(n[0].upper() + n[1:])
    return out

def tox_curta(s):
    s = s.replace("\x96", "-").replace("–", "-")
    m = re.search(r"Categoria\s*(\d)", s)
    return f"Cat. {m.group(1)}" if m else s.strip()[:30]

def amb_curta(s):
    s = norm(s)
    if "altamente" in s: return "I – Altamente perigoso"
    if "muito" in s: return "II – Muito perigoso"
    if "pouco" in s: return "IV – Pouco perigoso"
    if "perigoso" in s: return "III – Perigoso"
    return ""

CULT = {"soja": ("Soja", 0), "soja ogm": ("Soja", 1), "milho": ("Milho", 0), "milho ogm": ("Milho", 1),
        "feijão": ("Feijão", 0), "feijões": ("Feijão", 0), "todas as culturas": (None, 2)}

def main(src, dst):
    r = csv.DictReader(open(src, encoding="utf-8", newline=""), delimiter=";")
    prods, pidx = [], {}
    alvos = {"Soja": {}, "Milho": {}, "Feijão": {}}
    falt = collections.Counter()
    for row in r:
        c = CULT.get(row["CULTURA"].strip().lower())
        if not c: continue
        cult, flag = c
        reg = row["NR_REGISTRO"].strip()
        if reg not in pidx:
            ia, classe = row["INGREDIENTE_ATIVO"].strip(), row["CLASSE"].strip()
            g, f = grupos(ia, classe)
            for x in f: falt[(x, classe.split("/")[0])] += 1
            marcas = [m.strip() for m in row["MARCA_COMERCIAL"].split(";") if m.strip()]
            prods.append([reg, marcas, row["FORMULACAO"].split(" - ")[0].strip(), limpa_ia(ia), classe,
                          tox_curta(row["CLASSE_TOXICOLOGICA"]), amb_curta(row["CLASSE_AMBIENTAL"]),
                          row["TITULAR_DE_REGISTRO"].strip(), g])
            pidx[reg] = len(prods) - 1
        p = pidx[reg]
        cient = re.sub(r"\s+", " ", row["PRAGA_NOME_CIENTIFICO"].strip())
        if not cient: continue
        for cu in ([cult] if cult else ["Soja", "Milho", "Feijão"]):
            a = alvos[cu].setdefault(norm(cient), {"c": cient, "n": [], "p": {}})
            for n in limpa_comum(row["PRAGA_NOME_COMUM"]):
                if norm(n) not in [norm(x) for x in a["n"]]: a["n"].append(n)
            a["p"][p] = min(a["p"].get(p, 9), flag)
    out_alvos = {}
    for cu, d in alvos.items():
        lst = []
        for a in sorted(d.values(), key=lambda a: (-sum(1 for f in a["p"].values() if f < 2), -len(a["p"]))):
            ne = sum(1 for f in a["p"].values() if f < 2)
            lst.append([a["c"], a["n"][:6], [pp * 4 + fl for pp, fl in sorted(a["p"].items(), key=lambda kv: (kv[1], kv[0]))], ne])
        out_alvos[cu] = lst
    doc = {"fonte": "Agrofit/MAPA – Produtos formulados (dados.agricultura.gov.br), licença CC-BY",
           "gerado": datetime.date.today().isoformat(),
           "campos": ["registro", "marcas", "formulacao", "ingrediente_ativo", "classe", "toxicologica", "ambiental", "titular", "grupos_sugeridos"],
           "p": prods, "a": out_alvos}
    json.dump(doc, open(dst, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print(f"{len(prods)} produtos; alvos: " + ", ".join(f"{k} {len(v)}" for k, v in out_alvos.items()))
    print("ativos químicos sem grupo sugerido (ampliar IRAC/FRAC/HRAC acima):",
          [(k, n) for k, n in falt.most_common(30) if not any(x in norm(k[1]) for x in ["microbiol", "biolog", "feromon", "agente", "regulador", "ativador"])])

if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
