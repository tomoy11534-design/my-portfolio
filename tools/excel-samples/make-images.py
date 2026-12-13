# Excelで撮った画像（work/*.png）を、作品ページ用の webp と一覧のカバー画像にする
import os
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
WORK = os.path.join(HERE, 'work')
NAMES = ['shogo-6items-sample', 'iryo-shogo-sample', 'survey-input-sample',
         'buppan-input-sample', 'inquiry-log-sample', 'koumuten-jimu-sample',
         'buppan-renkei-sample-4', 'buppan-renkei-sample-3', 'buppan-renkei-sample-5']

# 1. 作品ページの画像（そのままの大きさで webp にする）
for n in NAMES:
    im = Image.open(os.path.join(WORK, n + '.png')).convert('RGB')
    dst = os.path.join(ROOT, 'images', 'works', 'excel-samples-' + n.replace('-sample', '') + '.webp')
    im.save(dst, 'WEBP', quality=90)
    print('保存', dst, im.size)

# 2. 一覧のカバー（物販の出品データと紙アンケートの入力を、1200x606 の白い紙に上下に置く）
cover = Image.new('RGB', (1200, 606), 'white')
y = 20
for n in ['buppan-input-sample', 'survey-input-sample']:
    im = Image.open(os.path.join(WORK, n + '.png')).convert('RGB')
    crop = im.crop((0, 0, 1040, im.height))
    scale = 1160 / crop.width
    crop = crop.resize((1160, int(crop.height * scale)), Image.LANCZOS)
    cover.paste(crop, (20, y))
    y += crop.height + 10
dst = os.path.join(ROOT, 'images', 'covers', 'excel-samples.webp')
cover.save(dst, 'WEBP', quality=90)
print('保存', dst)
