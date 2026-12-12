# Adding a regional language (Tamil, Telugu, Marathi, ...)

Rule: a language is shown to users ONLY after a native speaker has checked it. English and Hindi are built in.

1. Log in as admin, open **Admin > Languages**.
2. Tap **Download file** next to the language. You get a CSV: English | Hindi (reference) | the language.
3. Give it to a native speaker. They fill ONLY the last column (keep the file as CSV, UTF-8).
4. Tap **Upload file**. Texts are saved as *draft*. Users still do not see them.
5. Tap **Make live** and type the speaker's name. It works only when at least 95% of the texts are filled.
6. Uploading a new file later puts a live language back to draft until you tap Make live again. **Hide** switches it off at once.

How users get their language: at signup they pick state and city and the language list follows the state. A visitor whose phone is set to Hindi or to a live regional language gets a one-time "Use FieldIn in ...?" question. The choice is saved on the device and can be changed from the menu.

Source list of texts: `frontend/i18n-source.json`. Regenerate it with `node scripts/export-translations.mjs` after you add new English text.

## Practice file
`translations/marathi-FIRST-DRAFT.csv` is an AI-written first draft of Marathi. Upload it to practise the steps above. It must be corrected by a native Marathi speaker before real users see it.
