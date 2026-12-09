"""Gera sw.js com a versão do cache calculada pelo conteúdo do app.
Rode depois de qualquer alteração e antes do commit:  python3 _fonte/publicar.py
Sem isso, os celulares continuam com a cópia antiga do app guardada."""
import pathlib, hashlib
RAIZ = pathlib.Path(__file__).resolve().parent.parent
ARQS = ["index.html", "painel.html", "icons/logo-agrosolum.png", "vendor/supabase.js", "agrofit.json", "manifest.webmanifest",
        "icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-512.png"]
h = hashlib.sha256()
for a in ARQS:
    h.update(a.encode()); h.update((RAIZ / a).read_bytes())
v = h.hexdigest()[:10]
tpl = (RAIZ / "_fonte/sw.template.js").read_text(encoding="utf-8")
(RAIZ / "sw.js").write_text(tpl.replace("__VERSAO__", v), encoding="utf-8")
print("sw.js atualizado, versão do cache:", v)
