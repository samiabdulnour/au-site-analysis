"""The sheets' typeface: Neue Haas Unica Pro, where its files are in FUTURE_FONT_DIR (fonts/ at the repository's root
unless set), and Inter, Helvetica or Arial where they are not.

The font is licensed, so its files are not in the repository: put NeueHaasUnicaPro-Light, -LightIt, -Regular, -Medium
and -MediumIt there, as .ttf (TrueType outlines, which a PDF printer embeds as they are; a CFF .otf can come out as
Type 3 glyphs that some viewers draw as blobs) or as .otf. There is no Bold: Medium serves every weight from 500 up,
so a heading asks for 700 and gets Medium, not a bold faked from it.
"""
import os

DIR = os.environ.get('FUTURE_FONT_DIR') or os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'fonts'))
FAMILY = 'Neue Haas Unica Pro'
FACES = [('Light', '100 349', 'normal'), ('LightIt', '100 349', 'italic'), ('Regular', '350 499', 'normal'), ('Regular', '350 499', 'italic'),
         ('Medium', '500 900', 'normal'), ('MediumIt', '500 900', 'italic')]


def _file(name):
    for ext in ('ttf', 'otf'):
        p = os.path.join(DIR, f'NeueHaasUnicaPro-{name}.{ext}')
        if os.path.exists(p):
            return p
    return None


def css():
    """The @font-face rules for the sheets, or nothing where the font's files are not there."""
    out = []
    for name, weight, style in FACES:
        p = _file(name)
        if p:
            out.append(f"@font-face{{font-family:'{FAMILY}';src:url('file://{p}');font-weight:{weight};font-style:{style}}}")
    return ''.join(out)


HAVE = bool(_file('Regular'))
STACK = (f"'{FAMILY}',Inter,Helvetica,Arial,sans-serif" if HAVE else 'Inter,Helvetica,Arial,sans-serif')
