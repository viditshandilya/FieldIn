# VS Code mein change kiya, git push kiya, Render par nahi dikh raha

Pehle ye dekho: `https://<your-site>/api/version` kholo. Ye us commit ka pehla 7 akshar dikhata hai jo abhi live hai.
Apne GitHub ke latest commit se match karo (VS Code mein `git log -1 --format=%h`).

## Agar commit match NAHI karta (naya deploy live nahi hua)
1. **Render > service > Events**. Dekho latest deploy "Failed" to nahi. Build fail hone par Render purana version chalata rehta hai, isliye site "purani" dikhti hai. "Logs" mein error padho.
2. **Settings > Build & Deploy > Auto-Deploy** "Yes" hona chahiye, aur **Branch** wahi jis par push kar rahe ho (main vs master).
3. **Settings > Repository** wahi repo hona chahiye jis par push ho raha hai (fork ya purani repo to nahi).
4. Terminal mein `git status` aur `git log origin/main -1`. Agar commit sirf local hai, `git push` ho hi nahi raha (VS Code mein "Sync" ka number dekho).
5. Zip se nikala hua folder aur git wali folder alag to nahi? Edit usi folder mein karo jisme `.git` hai.
6. Manual: Render > **Manual Deploy > Clear build cache & deploy**.

## Agar commit match KARTA hai (deploy ho gaya, par page purana)
- Browser mein Ctrl+Shift+R. Phone par site data clear karo (service worker purani copy rakh sakta hai).
- Cloudflare lagaya hai to Caching > **Purge Everything**.

## Kuch changes sirf code se nahi dikhte
- `scripts/build-pages.mjs` / `build-landing.mjs` ka change: Docker inhe nahi chalata. Local mein `npm run build:site` chalao aur bane hue .html files bhi commit karo.
- Translations (`translations/`, `i18n-source.json`) database mein jaate hain; file badalne se live pack nahi badalta, admin se import karo.
- Render dashboard ke Environment variables code ke default se upar rehte hain.
- Seed/demo data sirf khaali database par chalta hai; purane data par asar nahi.
