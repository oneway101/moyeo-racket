# 미리보기 그림용 글꼴

[Pretendard](https://github.com/orioncactus/pretendard)(SIL Open Font License, `LICENSE.txt`)에서 `api/share-image.ts`에 쓰는 글자만 남긴 것입니다.
그림의 문구를 바꾸면 `--text`에 글자를 더해 다시 만듭니다(`pip install fonttools`, `npm pack pretendard`).

```bash
for w in Bold ExtraBold; do
  pyftsubset Pretendard-$w.otf --text='0123456789:월일화수목금토요참석투표마감모여라켓취소. ' --output-file=api/_fonts/$w.otf --layout-features='' --desubroutinize
done
```
