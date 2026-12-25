"""Geração privada em memória. Nunca versionar o resultado configurado."""
from pathlib import Path
import re


def rules(uid, email):
    if not (re.fullmatch(r'[A-Za-z0-9_-]{1,128}', uid)
            and re.fullmatch(r'[a-zA-Z0-9._+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]+', email)):
        raise ValueError('Titular inválido')
    base = (Path(__file__).resolve().parents[1]/'emuladores/firestore.rules').read_text()
    start = base.index('    function owner(uid) {')
    end = base.index('    function id(v)', start)
    return base[:start] + f"""    function owner(uid) {{
      return request.auth != null && uid == '{uid}' && request.auth.uid == uid
        && request.auth.token.firebase.sign_in_provider == 'google.com'
        && request.auth.token.email_verified == true
        && request.auth.token.email == '{email}';
    }}
""" + base[end:]
