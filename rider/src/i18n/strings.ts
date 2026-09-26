/**
 * The tiny key → { en, hi, pa } table (docs/RIDER-APP.md R5a).
 *
 * Every key used by an R5a screen (login, onboarding, the approved
 * landing) ships complete in all three languages — the brief's floor is
 * "pa for onboarding + job flow at minimum," and onboarding is the whole
 * of this milestone. `pa` is a working translation, not yet reviewed by a
 * native speaker; flag any correction as a follow-up, not a code change.
 *
 * A key with no `pa`/`hi` entry falls back to `en` — see `translate()` in
 * `./index.tsx`. That fallback exists for a key added after this file was
 * translated, not as a way to skip translating a screen.
 */

export interface StringEntry {
  en: string;
  hi?: string;
  pa?: string;
}

export const STRINGS = {
  // ---- common ----------------------------------------------------------
  "common.continue": { en: "Continue", hi: "जारी रखें", pa: "ਜਾਰੀ ਰੱਖੋ" },
  "common.back": { en: "Back", hi: "वापस", pa: "ਪਿੱਛੇ" },
  "common.save": { en: "Save", hi: "सेव करें", pa: "ਸੇਵ ਕਰੋ" },
  "common.saving": { en: "Saving…", hi: "सेव हो रहा है…", pa: "ਸੇਵ ਹੋ ਰਿਹਾ ਹੈ…" },
  "common.tryAgain": { en: "Try again", hi: "फिर कोशिश करें", pa: "ਦੁਬਾਰਾ ਕੋਸ਼ਿਸ਼ ਕਰੋ" },
  "common.signOut": { en: "Sign out", hi: "साइन आउट करें", pa: "ਸਾਈਨ ਆਊਟ ਕਰੋ" },
  "common.optional": { en: "Optional", hi: "वैकल्पिक", pa: "ਚੋਣਵਾਂ" },
  "common.takePhoto": { en: "Take photo", hi: "फ़ोटो लें", pa: "ਫੋਟੋ ਖਿੱਚੋ" },
  "common.retake": { en: "Retake", hi: "फिर से लें", pa: "ਦੁਬਾਰਾ ਖਿੱਚੋ" },
  "common.uploaded": { en: "Uploaded", hi: "अपलोड हो गया", pa: "ਅੱਪਲੋਡ ਹੋ ਗਿਆ" },
  "common.uploading": { en: "Uploading…", hi: "अपलोड हो रहा है…", pa: "ਅੱਪਲੋਡ ਹੋ ਰਿਹਾ ਹੈ…" },
  "common.submit": { en: "Submit", hi: "जमा करें", pa: "ਜਮ੍ਹਾਂ ਕਰੋ" },
  "common.cameraPermissionNeeded": {
    en: "Homekrafted Rider needs the camera for this photo. You can turn it on in your phone's Settings.",
    hi: "इस फ़ोटो के लिए Homekrafted Rider को कैमरे की ज़रूरत है। आप इसे फ़ोन की सेटिंग्स में चालू कर सकते हैं।",
    pa: "ਇਸ ਫੋਟੋ ਲਈ Homekrafted Rider ਨੂੰ ਕੈਮਰੇ ਦੀ ਲੋੜ ਹੈ। ਤੁਸੀਂ ਇਸਨੂੰ ਫ਼ੋਨ ਦੀਆਂ ਸੈਟਿੰਗਾਂ ਵਿੱਚ ਚਾਲੂ ਕਰ ਸਕਦੇ ਹੋ।",
  },

  // ---- language ----------------------------------------------------------
  "language.title": { en: "Choose your language", hi: "अपनी भाषा चुनें", pa: "ਆਪਣੀ ਭਾਸ਼ਾ ਚੁਣੋ" },
  "language.subtitle": {
    en: "You can change this any time from your account.",
    hi: "आप इसे अपने खाते से कभी भी बदल सकते हैं।",
    pa: "ਤੁਸੀਂ ਇਸਨੂੰ ਆਪਣੇ ਖਾਤੇ ਤੋਂ ਕਿਸੇ ਵੀ ਸਮੇਂ ਬਦਲ ਸਕਦੇ ਹੋ।",
  },

  // ---- login ----------------------------------------------------------
  "login.title": { en: "Sign in to ride", hi: "राइड के लिए साइन इन करें", pa: "ਰਾਈਡ ਲਈ ਸਾਈਨ ਇਨ ਕਰੋ" },
  "login.subtitle": {
    en: "We'll text you a one-time code.",
    hi: "हम आपको एक बार का कोड भेजेंगे।",
    pa: "ਅਸੀਂ ਤੁਹਾਨੂੰ ਇੱਕ ਵਾਰ ਵਰਤਿਆ ਜਾਣ ਵਾਲਾ ਕੋਡ ਭੇਜਾਂਗੇ।",
  },
  "login.phoneLabel": { en: "Mobile number", hi: "मोबाइल नंबर", pa: "ਮੋਬਾਈਲ ਨੰਬਰ" },
  "login.phoneExample": { en: "98765 43210", hi: "98765 43210", pa: "98765 43210" },
  "login.sendCode": { en: "Send me a code", hi: "मुझे कोड भेजें", pa: "ਮੈਨੂੰ ਕੋਡ ਭੇਜੋ" },
  "login.codeLabel": { en: "6-digit code", hi: "6 अंकों का कोड", pa: "6 ਅੰਕਾਂ ਦਾ ਕੋਡ" },
  "login.codeSentTo": {
    en: "We've sent a code to",
    hi: "हमने इस नंबर पर कोड भेज दिया है",
    pa: "ਅਸੀਂ ਇਸ ਨੰਬਰ 'ਤੇ ਕੋਡ ਭੇਜ ਦਿੱਤਾ ਹੈ",
  },
  "login.changeNumber": { en: "Change number", hi: "नंबर बदलें", pa: "ਨੰਬਰ ਬਦਲੋ" },
  "login.verify": { en: "Verify and continue", hi: "सत्यापित करें और जारी रखें", pa: "ਤਸਦੀਕ ਕਰੋ ਅਤੇ ਜਾਰੀ ਰੱਖੋ" },
  "login.resend": { en: "Resend code", hi: "कोड फिर भेजें", pa: "ਕੋਡ ਦੁਬਾਰਾ ਭੇਜੋ" },
  "login.nameLabel": { en: "Your full name", hi: "आपका पूरा नाम", pa: "ਤੁਹਾਡਾ ਪੂਰਾ ਨਾਮ" },
  "login.existingAccount": {
    en: "This number already has a HomeKrafter or admin account — use a different number to ride.",
    hi: "इस नंबर पर पहले से एक HomeKrafter या admin खाता है — राइड के लिए दूसरा नंबर इस्तेमाल करें।",
    pa: "ਇਸ ਨੰਬਰ 'ਤੇ ਪਹਿਲਾਂ ਹੀ ਇੱਕ HomeKrafter ਜਾਂ admin ਖਾਤਾ ਹੈ — ਰਾਈਡ ਲਈ ਵੱਖਰਾ ਨੰਬਰ ਵਰਤੋ।",
  },

  // ---- onboarding: consents -------------------------------------------
  "consents.title": { en: "Before you start", hi: "शुरू करने से पहले", pa: "ਸ਼ੁਰੂ ਕਰਨ ਤੋਂ ਪਹਿਲਾਂ" },
  "consents.agreement": { en: "Rider Agreement", hi: "राइडर समझौता", pa: "ਰਾਈਡਰ ਸਮਝੌਤਾ" },
  "consents.agreementBody": {
    en: "I have read and agree to the Rider Agreement, including how deliveries, pay and cash collection work.",
    hi: "मैंने राइडर समझौता पढ़ लिया है और उससे सहमत हूँ, जिसमें डिलीवरी, भुगतान और नकद संग्रह की प्रक्रिया शामिल है।",
    pa: "ਮੈਂ ਰਾਈਡਰ ਸਮਝੌਤਾ ਪੜ੍ਹ ਲਿਆ ਹੈ ਅਤੇ ਇਸ ਨਾਲ ਸਹਿਮਤ ਹਾਂ, ਜਿਸ ਵਿੱਚ ਡਿਲੀਵਰੀ, ਭੁਗਤਾਨ ਅਤੇ ਨਕਦ ਇਕੱਠਾ ਕਰਨ ਦਾ ਤਰੀਕਾ ਸ਼ਾਮਲ ਹੈ।",
  },
  "consents.privacy": { en: "Privacy Policy", hi: "गोपनीयता नीति", pa: "ਪਰਦੇਦਾਰੀ ਨੀਤੀ" },
  "consents.privacyBody": {
    en: "I agree to how Homekrafted collects and uses my information, as explained in the Privacy Policy.",
    hi: "मैं सहमत हूँ कि Homekrafted मेरी जानकारी को गोपनीयता नीति में बताए अनुसार एकत्र और उपयोग करे।",
    pa: "ਮੈਂ ਸਹਿਮਤ ਹਾਂ ਕਿ Homekrafted ਮੇਰੀ ਜਾਣਕਾਰੀ ਨੂੰ ਪਰਦੇਦਾਰੀ ਨੀਤੀ ਵਿੱਚ ਦੱਸੇ ਅਨੁਸਾਰ ਇਕੱਠਾ ਅਤੇ ਵਰਤੇ।",
  },
  "consents.location": { en: "Location while on duty", hi: "ड्यूटी पर होने पर लोकेशन", pa: "ਡਿਊਟੀ 'ਤੇ ਹੋਣ ਵੇਲੇ ਟਿਕਾਣਾ" },
  "consents.locationBody": {
    en: "I agree that the app can use my location while I'm online or on a delivery, so nearby orders can find me. It stops the moment I go offline.",
    hi: "मैं सहमत हूँ कि जब मैं ऑनलाइन या डिलीवरी पर हूँ तब ऐप मेरी लोकेशन इस्तेमाल कर सकता है, ताकि नज़दीकी ऑर्डर मुझ तक पहुँच सकें। ऑफ़लाइन होते ही यह बंद हो जाता है।",
    pa: "ਮੈਂ ਸਹਿਮਤ ਹਾਂ ਕਿ ਜਦੋਂ ਮੈਂ ਆਨਲਾਈਨ ਜਾਂ ਡਿਲੀਵਰੀ 'ਤੇ ਹਾਂ ਤਾਂ ਐਪ ਮੇਰਾ ਟਿਕਾਣਾ ਵਰਤ ਸਕਦੀ ਹੈ, ਤਾਂ ਜੋ ਨੇੜਲੇ ਆਰਡਰ ਮੈਨੂੰ ਲੱਭ ਸਕਣ। ਆਫਲਾਈਨ ਹੁੰਦੇ ਹੀ ਇਹ ਬੰਦ ਹੋ ਜਾਂਦਾ ਹੈ।",
  },
  "consents.bgv": { en: "Background verification", hi: "पृष्ठभूमि सत्यापन", pa: "ਪਿਛੋਕੜ ਤਸਦੀਕ" },
  "consents.bgvBody": {
    en: "I agree to Homekrafted verifying my identity and documents before I start riding.",
    hi: "मैं सहमत हूँ कि राइडिंग शुरू करने से पहले Homekrafted मेरी पहचान और दस्तावेज़ों की जांच करे।",
    pa: "ਮੈਂ ਸਹਿਮਤ ਹਾਂ ਕਿ ਰਾਈਡਿੰਗ ਸ਼ੁਰੂ ਕਰਨ ਤੋਂ ਪਹਿਲਾਂ Homekrafted ਮੇਰੀ ਪਛਾਣ ਅਤੇ ਦਸਤਾਵੇਜ਼ਾਂ ਦੀ ਜਾਂਚ ਕਰੇ।",
  },
  "consents.mustAcceptAll": {
    en: "You'll need to agree to all four before you can continue.",
    hi: "जारी रखने के लिए आपको चारों से सहमत होना होगा।",
    pa: "ਜਾਰੀ ਰੱਖਣ ਲਈ ਤੁਹਾਨੂੰ ਚਾਰੇ ਨਾਲ ਸਹਿਮਤ ਹੋਣਾ ਪਵੇਗਾ।",
  },
  "consents.readAgreement": {
    en: "Read the Rider Agreement",
    hi: "राइडर समझौता पढ़ें",
    pa: "ਰਾਈਡਰ ਸਮਝੌਤਾ ਪੜ੍ਹੋ",
  },
  "consents.readPrivacy": {
    en: "Read the Privacy Policy",
    hi: "गोपनीयता नीति पढ़ें",
    pa: "ਪਰਦੇਦਾਰੀ ਨੀਤੀ ਪੜ੍ਹੋ",
  },
  "consents.versionLine": {
    en: "Version {version} · in force from {date}",
    hi: "संस्करण {version} · {date} से लागू",
    pa: "ਵਰਜ਼ਨ {version} · {date} ਤੋਂ ਲਾਗੂ",
  },
  "consents.loadingLegal": {
    en: "Getting the latest documents…",
    hi: "नवीनतम दस्तावेज़ लाए जा रहे हैं…",
    pa: "ਤਾਜ਼ਾ ਦਸਤਾਵੇਜ਼ ਲਿਆਂਦੇ ਜਾ ਰਹੇ ਹਨ…",
  },
  "consents.legalError": {
    en: "We couldn't load the latest Rider Agreement and Privacy Policy, so you can't agree to them yet.",
    hi: "हम नवीनतम राइडर समझौता और गोपनीयता नीति लोड नहीं कर सके, इसलिए आप अभी उनसे सहमत नहीं हो सकते।",
    pa: "ਅਸੀਂ ਤਾਜ਼ਾ ਰਾਈਡਰ ਸਮਝੌਤਾ ਅਤੇ ਪਰਦੇਦਾਰੀ ਨੀਤੀ ਲੋਡ ਨਹੀਂ ਕਰ ਸਕੇ, ਇਸ ਲਈ ਤੁਸੀਂ ਹਾਲੇ ਇਨ੍ਹਾਂ ਨਾਲ ਸਹਿਮਤ ਨਹੀਂ ਹੋ ਸਕਦੇ।",
  },

  // ---- onboarding: personal -------------------------------------------
  "personal.title": { en: "About you", hi: "आपके बारे में", pa: "ਤੁਹਾਡੇ ਬਾਰੇ" },
  "personal.fullName": { en: "Full name (as on Aadhaar)", hi: "पूरा नाम (आधार जैसा)", pa: "ਪੂਰਾ ਨਾਮ (ਆਧਾਰ ਅਨੁਸਾਰ)" },
  "personal.dob": { en: "Date of birth", hi: "जन्म तिथि", pa: "ਜਨਮ ਮਿਤੀ" },
  "personal.dobExample": { en: "DD/MM/YYYY", hi: "DD/MM/YYYY", pa: "DD/MM/YYYY" },
  "personal.gender": { en: "Gender", hi: "लिंग", pa: "ਲਿੰਗ" },
  "personal.email": { en: "Email", hi: "ईमेल", pa: "ਈਮੇਲ" },
  "personal.homeLine1": { en: "House / street", hi: "घर / गली", pa: "ਘਰ / ਗਲੀ" },
  "personal.homeLine2": { en: "Area / landmark", hi: "इलाका / लैंडमार्क", pa: "ਇਲਾਕਾ / ਪਛਾਣ-ਚਿੰਨ੍ਹ" },
  "personal.homeCity": { en: "City", hi: "शहर", pa: "ਸ਼ਹਿਰ" },
  "personal.homePincode": { en: "Pincode", hi: "पिनकोड", pa: "ਪਿਨਕੋਡ" },
  "personal.languages": {
    en: "Languages you speak",
    hi: "आप कौन सी भाषाएं बोलते हैं",
    pa: "ਤੁਸੀਂ ਕਿਹੜੀਆਂ ਭਾਸ਼ਾਵਾਂ ਬੋਲਦੇ ਹੋ",
  },

  // ---- onboarding: emergency -------------------------------------------
  "emergency.title": { en: "Emergency contact", hi: "आपातकालीन संपर्क", pa: "ਐਮਰਜੈਂਸੀ ਸੰਪਰਕ" },
  "emergency.subtitle": {
    en: "Someone we can reach if something goes wrong on the road.",
    hi: "अगर सड़क पर कुछ गलत हो तो हम किससे संपर्क कर सकते हैं।",
    pa: "ਜੇ ਸੜਕ 'ਤੇ ਕੁਝ ਗਲਤ ਹੋਵੇ ਤਾਂ ਅਸੀਂ ਕਿਸ ਨਾਲ ਸੰਪਰਕ ਕਰ ਸਕਦੇ ਹਾਂ।",
  },
  "emergency.name": { en: "Their name", hi: "उनका नाम", pa: "ਉਹਨਾਂ ਦਾ ਨਾਮ" },
  "emergency.relation": { en: "Relation to you", hi: "आपसे रिश्ता", pa: "ਤੁਹਾਡੇ ਨਾਲ ਰਿਸ਼ਤਾ" },
  "emergency.phone": { en: "Their phone number", hi: "उनका फ़ोन नंबर", pa: "ਉਹਨਾਂ ਦਾ ਫ਼ੋਨ ਨੰਬਰ" },
  "emergency.samePhoneError": {
    en: "This has to be someone else's number, not your own.",
    hi: "यह किसी और का नंबर होना चाहिए, आपका अपना नहीं।",
    pa: "ਇਹ ਕਿਸੇ ਹੋਰ ਦਾ ਨੰਬਰ ਹੋਣਾ ਚਾਹੀਦਾ ਹੈ, ਤੁਹਾਡਾ ਆਪਣਾ ਨਹੀਂ।",
  },

  // ---- onboarding: vehicle -------------------------------------------
  "vehicle.title": { en: "Your vehicle", hi: "आपका वाहन", pa: "ਤੁਹਾਡਾ ਵਾਹਨ" },
  "vehicle.type": { en: "What do you ride?", hi: "आप क्या चलाते हैं?", pa: "ਤੁਸੀਂ ਕੀ ਚਲਾਉਂਦੇ ਹੋ?" },
  "vehicle.bicycle": { en: "Bicycle", hi: "साइकिल", pa: "ਸਾਈਕਲ" },
  "vehicle.ev_bike": { en: "E-bike (under 250W)", hi: "ई-बाइक (250W से कम)", pa: "ਈ-ਬਾਈਕ (250W ਤੋਂ ਘੱਟ)" },
  "vehicle.scooter": { en: "Scooter", hi: "स्कूटर", pa: "ਸਕੂਟਰ" },
  "vehicle.motorcycle": { en: "Motorcycle", hi: "मोटरसाइकिल", pa: "ਮੋਟਰਸਾਈਕਲ" },
  "vehicle.number": { en: "Registration number", hi: "पंजीकरण नंबर", pa: "ਰਜਿਸਟ੍ਰੇਸ਼ਨ ਨੰਬਰ" },
  "vehicle.numberExample": { en: "CH01AB1234", hi: "CH01AB1234", pa: "CH01AB1234" },
  "vehicle.dlNumber": { en: "Driving licence number", hi: "ड्राइविंग लाइसेंस नंबर", pa: "ਡਰਾਈਵਿੰਗ ਲਾਇਸੈਂਸ ਨੰਬਰ" },
  "vehicle.dlExpiry": { en: "Licence expiry date", hi: "लाइसेंस समाप्ति तिथि", pa: "ਲਾਇਸੈਂਸ ਮਿਆਦ ਖਤਮ ਹੋਣ ਦੀ ਮਿਤੀ" },

  // ---- onboarding: identity -------------------------------------------
  "identity.title": { en: "Identity", hi: "पहचान", pa: "ਪਛਾਣ" },
  "identity.aadhaarLast4": {
    en: "Last 4 digits of your Aadhaar",
    hi: "आपके आधार के आख़िरी 4 अंक",
    pa: "ਤੁਹਾਡੇ ਆਧਾਰ ਦੇ ਆਖਰੀ 4 ਅੰਕ",
  },
  // What the app keeps is the last 4 digits of the NUMBER the rider types. It
  // does not mask a PHOTOGRAPH: the Aadhaar photos (documents step) are stored
  // as taken, and both sides of the card print the whole number — so this line
  // may not say "we never store the full number", and the rider is told to
  // cover the first 8 digits themselves (`identity.aadhaarPhotoCover`, shown
  // above each Aadhaar photo). The privacy notice makes the same promise.
  "identity.aadhaarHelper": {
    en: "Type only the last 4 digits — that's all we keep of the number you type. The photos of your Aadhaar card must not show the first 8 digits, so cover them before you take each photo.",
    hi: "सिर्फ़ आख़िरी 4 अंक लिखें — आपके लिखे नंबर के बस इतने ही अंक हम रखते हैं। आपके आधार कार्ड की फ़ोटो में पहले 8 अंक नहीं दिखने चाहिए, इसलिए हर फ़ोटो लेने से पहले उन्हें ढक लें।",
    pa: "ਸਿਰਫ਼ ਆਖਰੀ 4 ਅੰਕ ਲਿਖੋ — ਤੁਹਾਡੇ ਲਿਖੇ ਨੰਬਰ ਦੇ ਬੱਸ ਇੰਨੇ ਹੀ ਅੰਕ ਅਸੀਂ ਰੱਖਦੇ ਹਾਂ। ਤੁਹਾਡੇ ਆਧਾਰ ਕਾਰਡ ਦੀਆਂ ਫੋਟੋਆਂ ਵਿੱਚ ਪਹਿਲੇ 8 ਅੰਕ ਨਹੀਂ ਦਿਸਣੇ ਚਾਹੀਦੇ, ਇਸ ਲਈ ਹਰ ਫੋਟੋ ਖਿੱਚਣ ਤੋਂ ਪਹਿਲਾਂ ਉਨ੍ਹਾਂ ਨੂੰ ਢੱਕ ਲਓ।",
  },
  // Shown BEFORE the camera control on the Aadhaar (front) and (back) tiles.
  // Kept under `identity.` so the parity test holds it to en + hi + pa.
  "identity.aadhaarPhotoCover": {
    en: "Cover the first 8 digits of your Aadhaar number before you take the photo.",
    hi: "फ़ोटो लेने से पहले अपने आधार नंबर के पहले 8 अंक ढक लें।",
    pa: "ਫੋਟੋ ਖਿੱਚਣ ਤੋਂ ਪਹਿਲਾਂ ਆਪਣੇ ਆਧਾਰ ਨੰਬਰ ਦੇ ਪਹਿਲੇ 8 ਅੰਕ ਢੱਕ ਲਓ।",
  },
  "identity.pan": { en: "PAN number", hi: "पैन नंबर", pa: "ਪੈਨ ਨੰਬਰ" },

  // ---- onboarding: bank -------------------------------------------
  "bank.title": { en: "Where you get paid", hi: "आपका भुगतान कहाँ आएगा", pa: "ਤੁਹਾਡਾ ਭੁਗਤਾਨ ਕਿੱਥੇ ਆਵੇਗਾ" },
  "bank.accountName": { en: "Account holder name", hi: "खाताधारक का नाम", pa: "ਖਾਤਾਧਾਰਕ ਦਾ ਨਾਮ" },
  "bank.accountNumber": { en: "Account number", hi: "खाता नंबर", pa: "ਖਾਤਾ ਨੰਬਰ" },
  "bank.accountNumberConfirm": { en: "Re-enter account number", hi: "खाता नंबर फिर से लिखें", pa: "ਖਾਤਾ ਨੰਬਰ ਦੁਬਾਰਾ ਲਿਖੋ" },
  "bank.mismatch": {
    en: "The account numbers don't match.",
    hi: "खाता नंबर मेल नहीं खाते।",
    pa: "ਖਾਤਾ ਨੰਬਰ ਮੇਲ ਨਹੀਂ ਖਾਂਦੇ।",
  },
  "bank.ifsc": { en: "IFSC code", hi: "IFSC कोड", pa: "IFSC ਕੋਡ" },
  "bank.or": { en: "or", hi: "या", pa: "ਜਾਂ" },
  "bank.upiId": { en: "UPI ID", hi: "UPI आईडी", pa: "UPI ਆਈਡੀ" },

  // ---- onboarding: documents -------------------------------------------
  "documents.title": { en: "Your documents", hi: "आपके दस्तावेज़", pa: "ਤੁਹਾਡੇ ਦਸਤਾਵੇਜ਼" },
  "documents.subtitle": {
    en: "Camera only — a proof photo has to be taken now, not picked from your gallery.",
    hi: "केवल कैमरा — प्रूफ़ फ़ोटो अभी लेनी होगी, गैलरी से नहीं चुननी।",
    pa: "ਸਿਰਫ਼ ਕੈਮਰਾ — ਸਬੂਤ ਫੋਟੋ ਹੁਣੇ ਖਿੱਚਣੀ ਹੋਵੇਗੀ, ਗੈਲਰੀ ਤੋਂ ਨਹੀਂ ਚੁਣਨੀ।",
  },
  "documents.kind.selfie": { en: "A selfie", hi: "एक सेल्फ़ी", pa: "ਇੱਕ ਸੈਲਫੀ" },
  "documents.kind.aadhaar_front": { en: "Aadhaar (front)", hi: "आधार (आगे का हिस्सा)", pa: "ਆਧਾਰ (ਅਗਲਾ ਪਾਸਾ)" },
  "documents.kind.aadhaar_back": { en: "Aadhaar (back)", hi: "आधार (पीछे का हिस्सा)", pa: "ਆਧਾਰ (ਪਿਛਲਾ ਪਾਸਾ)" },
  "documents.kind.pan": { en: "PAN card", hi: "पैन कार्ड", pa: "ਪੈਨ ਕਾਰਡ" },
  "documents.kind.dl_front": { en: "Driving licence (front)", hi: "ड्राइविंग लाइसेंस (आगे)", pa: "ਡਰਾਈਵਿੰਗ ਲਾਇਸੈਂਸ (ਅਗਲਾ)" },
  "documents.kind.dl_back": { en: "Driving licence (back)", hi: "ड्राइविंग लाइसेंस (पीछे)", pa: "ਡਰਾਈਵਿੰਗ ਲਾਇਸੈਂਸ (ਪਿਛਲਾ)" },
  "documents.kind.vehicle_rc": { en: "Vehicle RC", hi: "वाहन आरसी", pa: "ਵਾਹਨ RC" },
  "documents.kind.vehicle_insurance": { en: "Vehicle insurance", hi: "वाहन बीमा", pa: "ਵਾਹਨ ਬੀਮਾ" },
  "documents.kind.vehicle_photo": {
    en: "Photo of your vehicle with its plate",
    hi: "नंबर प्लेट सहित आपके वाहन की फ़ोटो",
    pa: "ਨੰਬਰ ਪਲੇਟ ਸਮੇਤ ਤੁਹਾਡੇ ਵਾਹਨ ਦੀ ਫੋਟੋ",
  },
  "documents.kind.bank_proof": {
    en: "Cancelled cheque or passbook photo",
    hi: "कैंसल चेक या पासबुक की फ़ोटो",
    pa: "ਕੈਂਸਲ ਚੈੱਕ ਜਾਂ ਪਾਸਬੁੱਕ ਦੀ ਫੋਟੋ",
  },
  "documents.status.pending": { en: "Waiting for review", hi: "समीक्षा का इंतज़ार", pa: "ਸਮੀਖਿਆ ਦੀ ਉਡੀਕ" },
  "documents.status.approved": { en: "Approved", hi: "मंज़ूर", pa: "ਮਨਜ਼ੂਰ" },
  "documents.status.rejected": { en: "Needs a retake", hi: "फिर से लेनी होगी", pa: "ਦੁਬਾਰਾ ਖਿੱਚਣ ਦੀ ਲੋੜ" },

  // ---- onboarding: zone -------------------------------------------
  "zone.title": { en: "Where will you ride?", hi: "आप कहाँ राइड करेंगे?", pa: "ਤੁਸੀਂ ਕਿੱਥੇ ਰਾਈਡ ਕਰੋਗੇ?" },
  "zone.subtitle": {
    en: "Pick the area you'll usually work in — you can ask to change this later.",
    hi: "वह इलाका चुनें जहाँ आप आमतौर पर काम करेंगे — बाद में इसे बदलने का अनुरोध किया जा सकता है।",
    pa: "ਉਹ ਇਲਾਕਾ ਚੁਣੋ ਜਿੱਥੇ ਤੁਸੀਂ ਆਮ ਤੌਰ 'ਤੇ ਕੰਮ ਕਰੋਗੇ — ਬਾਅਦ ਵਿੱਚ ਇਸਨੂੰ ਬਦਲਣ ਦੀ ਬੇਨਤੀ ਕੀਤੀ ਜਾ ਸਕਦੀ ਹੈ।",
  },
  "zone.empty": {
    en: "No zones are open yet — check back soon.",
    hi: "अभी कोई क्षेत्र खुला नहीं है — जल्द ही फिर देखें।",
    pa: "ਹਾਲੇ ਕੋਈ ਖੇਤਰ ਖੁੱਲ੍ਹਾ ਨਹੀਂ ਹੈ — ਜਲਦੀ ਹੀ ਦੁਬਾਰਾ ਦੇਖੋ।",
  },

  // ---- onboarding: kit -------------------------------------------
  "kit.title": { en: "Kit size", hi: "किट का आकार", pa: "ਕਿੱਟ ਦਾ ਆਕਾਰ" },
  "kit.subtitle": {
    en: "For your Homekrafted T-shirt and bag.",
    hi: "आपकी Homekrafted टी-शर्ट और बैग के लिए।",
    pa: "ਤੁਹਾਡੀ Homekrafted ਟੀ-ਸ਼ਰਟ ਅਤੇ ਬੈਗ ਲਈ।",
  },

  // ---- onboarding: review -------------------------------------------
  "review.title": { en: "Review and submit", hi: "समीक्षा करें और जमा करें", pa: "ਸਮੀਖਿਆ ਕਰੋ ਅਤੇ ਜਮ੍ਹਾਂ ਕਰੋ" },
  "review.subtitle": {
    en: "Check everything below, then submit for review.",
    hi: "नीचे सब कुछ जांच लें, फिर समीक्षा के लिए जमा करें।",
    pa: "ਹੇਠਾਂ ਸਭ ਕੁਝ ਜਾਂਚ ਲਓ, ਫਿਰ ਸਮੀਖਿਆ ਲਈ ਜਮ੍ਹਾਂ ਕਰੋ।",
  },
  "review.missingTitle": {
    en: "A few things are still needed",
    hi: "अभी कुछ और चीज़ें चाहिए",
    pa: "ਹਾਲੇ ਕੁਝ ਹੋਰ ਚੀਜ਼ਾਂ ਦੀ ਲੋੜ ਹੈ",
  },
  "review.edit": { en: "Edit", hi: "बदलें", pa: "ਬਦਲੋ" },
  "review.submit": { en: "Submit application", hi: "आवेदन जमा करें", pa: "ਅਰਜ਼ੀ ਜਮ੍ਹਾਂ ਕਰੋ" },

  // ---- onboarding: status -------------------------------------------
  "status.underReviewTitle": { en: "Under review", hi: "समीक्षा में", pa: "ਸਮੀਖਿਆ ਅਧੀਨ" },
  // No approval-time promise: review is a person reading documents and nothing in the product commits
  // to a duration (the recruitment page's rule, which `client/lib/rider-legal/recruitment.ts` states
  // and its spec enforces; pinned here by `test/disclosureCopy.spec.ts`). It no longer says "we'll let
  // you know" either: the server does send a message on approval (`admin/riders/riders.service.ts#approve`,
  // through `deliver()`), but whether one reaches a phone depends on provider keys nobody has verified
  // on production, so the app promises only the channel it can vouch for — THIS screen. What is TRUE:
  // coming back to it shows the result — an approved rider is sent into the app, a rejected one sees
  // the reason. hi/pa are UNREVIEWED by a native speaker (see the note above `disclosure.title`).
  "status.underReviewBody": {
    en: "We're checking your details and documents. Come back to this screen to see the result.",
    hi: "हम आपकी जानकारी और दस्तावेज़ों की जांच कर रहे हैं। नतीजा देखने के लिए इसी स्क्रीन पर वापस आएं।",
    pa: "ਅਸੀਂ ਤੁਹਾਡੀ ਜਾਣਕਾਰੀ ਅਤੇ ਦਸਤਾਵੇਜ਼ਾਂ ਦੀ ਜਾਂਚ ਕਰ ਰਹੇ ਹਾਂ। ਨਤੀਜਾ ਦੇਖਣ ਲਈ ਇਸ ਸਕਰੀਨ 'ਤੇ ਵਾਪਸ ਆਓ।",
  },
  "status.rejectedTitle": { en: "A few things to fix", hi: "कुछ चीज़ें ठीक करनी हैं", pa: "ਕੁਝ ਚੀਜ਼ਾਂ ਠੀਕ ਕਰਨੀਆਂ ਹਨ" },
  "status.rejectedBody": {
    en: "We couldn't approve your application yet:",
    hi: "हम अभी आपका आवेदन मंज़ूर नहीं कर सके:",
    pa: "ਅਸੀਂ ਹਾਲੇ ਤੁਹਾਡੀ ਅਰਜ਼ੀ ਮਨਜ਼ੂਰ ਨਹੀਂ ਕਰ ਸਕੇ:",
  },
  "status.fix": { en: "Fix this", hi: "इसे ठीक करें", pa: "ਇਸਨੂੰ ਠੀਕ ਕਰੋ" },
  "status.suspendedTitle": { en: "Your account is paused", hi: "आपका खाता रोका गया है", pa: "ਤੁਹਾਡਾ ਖਾਤਾ ਰੋਕਿਆ ਗਿਆ ਹੈ" },
  "status.suspendedBody": {
    en: "Contact support to find out why and what to do next.",
    hi: "कारण और आगे क्या करना है यह जानने के लिए सहायता टीम से संपर्क करें।",
    pa: "ਕਾਰਨ ਅਤੇ ਅੱਗੇ ਕੀ ਕਰਨਾ ਹੈ ਇਹ ਜਾਣਨ ਲਈ ਸਹਾਇਤਾ ਟੀਮ ਨਾਲ ਸੰਪਰਕ ਕਰੋ।",
  },
  "status.closedTitle": {
    en: "Your rider account is closed",
    hi: "आपका राइडर खाता बंद है",
    pa: "ਤੁਹਾਡਾ ਰਾਈਡਰ ਖਾਤਾ ਬੰਦ ਹੈ",
  },
  "status.closedBody": {
    en: "You're no longer on duty and won't get orders. If you think this is a mistake, or you need your records, contact support.",
    hi: "आप अब ड्यूटी पर नहीं हैं और आपको ऑर्डर नहीं मिलेंगे। अगर आपको लगता है कि यह गलती है, या आपको अपने रिकॉर्ड चाहिए, तो सहायता से संपर्क करें।",
    pa: "ਤੁਸੀਂ ਹੁਣ ਡਿਊਟੀ 'ਤੇ ਨਹੀਂ ਹੋ ਅਤੇ ਤੁਹਾਨੂੰ ਆਰਡਰ ਨਹੀਂ ਮਿਲਣਗੇ। ਜੇ ਤੁਹਾਨੂੰ ਲੱਗਦਾ ਹੈ ਕਿ ਇਹ ਗਲਤੀ ਹੈ, ਜਾਂ ਤੁਹਾਨੂੰ ਆਪਣੇ ਰਿਕਾਰਡ ਚਾਹੀਦੇ ਹਨ, ਤਾਂ ਸਹਾਇਤਾ ਨਾਲ ਸੰਪਰਕ ਕਰੋ।",
  },

  // ---- common (R5b additions) ------------------------------------------
  "common.cancel": { en: "Cancel", hi: "रद्द करें", pa: "ਰੱਦ ਕਰੋ" },
  "common.close": { en: "Close", hi: "बंद करें", pa: "ਬੰਦ ਕਰੋ" },
  "common.navigate": { en: "Navigate", hi: "रास्ता दिखाएं", pa: "ਰਸਤਾ ਵਿਖਾਓ" },
  "common.call": { en: "Call", hi: "कॉल करें", pa: "ਕਾਲ ਕਰੋ" },
  "common.openSettings": { en: "Open settings", hi: "सेटिंग्स खोलें", pa: "ਸੈਟਿੰਗਾਂ ਖੋਲ੍ਹੋ" },

  // ---- tab bar -------------------------------------------------------
  "tabs.home": { en: "Home", hi: "होम", pa: "ਹੋਮ" },
  "tabs.earnings": { en: "Earnings", hi: "कमाई", pa: "ਕਮਾਈ" },
  "tabs.cash": { en: "Cash", hi: "नकद", pa: "ਨਕਦ" },
  "tabs.account": { en: "Account", hi: "खाता", pa: "ਖਾਤਾ" },

  // ---- home / duty -----------------------------------------------------
  "home.goOnline": { en: "Go online", hi: "ऑनलाइन जाएं", pa: "ਆਨਲਾਈਨ ਜਾਓ" },
  "home.goOffline": { en: "Go offline", hi: "ऑफ़लाइन जाएं", pa: "ਆਫਲਾਈਨ ਜਾਓ" },
  "home.onlineStatus": { en: "You're online", hi: "आप ऑनलाइन हैं", pa: "ਤੁਸੀਂ ਆਨਲਾਈਨ ਹੋ" },
  "home.offlineStatus": { en: "You're offline", hi: "आप ऑफ़लाइन हैं", pa: "ਤੁਸੀਂ ਆਫਲਾਈਨ ਹੋ" },
  "home.onlineHint": {
    en: "Waiting for a nearby order.",
    hi: "नज़दीकी ऑर्डर का इंतज़ार है।",
    pa: "ਨੇੜਲੇ ਆਰਡਰ ਦੀ ਉਡੀਕ ਹੈ।",
  },
  "home.todayTitle": { en: "Today", hi: "आज", pa: "ਅੱਜ" },
  "home.todayDeliveries": { en: "Deliveries today", hi: "आज की डिलीवरी", pa: "ਅੱਜ ਦੀਆਂ ਡਿਲੀਵਰੀਆਂ" },
  "home.todayPay": { en: "Pay today", hi: "आज का भुगतान", pa: "ਅੱਜ ਦਾ ਭੁਗਤਾਨ" },
  "home.todayPlaceholder": {
    en: "Real numbers arrive with Earnings, in the next update.",
    hi: "असली आंकड़े अगले अपडेट में 'कमाई' के साथ आएंगे।",
    pa: "ਅਸਲ ਅੰਕੜੇ ਅਗਲੇ ਅੱਪਡੇਟ ਵਿੱਚ 'ਕਮਾਈ' ਨਾਲ ਆਉਣਗੇ।",
  },
  "home.allTimeDeliveries": { en: "All-time deliveries", hi: "अब तक की कुल डिलीवरी", pa: "ਹੁਣ ਤੱਕ ਦੀਆਂ ਕੁੱਲ ਡਿਲੀਵਰੀਆਂ" },
  "home.cashTitle": { en: "Cash in hand", hi: "हाथ में नकद", pa: "ਹੱਥ ਵਿੱਚ ਨਕਦ" },
  "home.cashOfLimit": { en: "of your limit", hi: "आपकी सीमा में से", pa: "ਤੁਹਾਡੀ ਸੀਮਾ ਵਿੱਚੋਂ" },
  "home.zoneTitle": { en: "Your zone", hi: "आपका क्षेत्र", pa: "ਤੁਹਾਡਾ ਖੇਤਰ" },
  "home.zoneNotSet": { en: "Not set", hi: "सेट नहीं है", pa: "ਸੈੱਟ ਨਹੀਂ ਹੈ" },
  "home.activeJobTitle": { en: "You have a delivery in progress", hi: "आपकी एक डिलीवरी चल रही है", pa: "ਤੁਹਾਡੀ ਇੱਕ ਡਿਲੀਵਰੀ ਚੱਲ ਰਹੀ ਹੈ" },
  "home.activeJobContinue": { en: "Continue delivery", hi: "डिलीवरी जारी रखें", pa: "ਡਿਲੀਵਰੀ ਜਾਰੀ ਰੱਖੋ" },
  "home.checkPermissions": { en: "Check app permissions", hi: "ऐप की अनुमतियां जांचें", pa: "ਐਪ ਦੀਆਂ ਇਜਾਜ਼ਤਾਂ ਜਾਂਚੋ" },

  // ---- duty (go online/offline errors) ----------------------------------
  "duty.foregroundDenied": {
    en: "Homekrafted Rider needs your location to find you nearby orders. Turn it on in Settings, then try again.",
    hi: "नज़दीकी ऑर्डर ढूंढने के लिए Homekrafted Rider को आपकी लोकेशन चाहिए। सेटिंग्स में इसे चालू करें, फिर दोबारा कोशिश करें।",
    pa: "ਨੇੜਲੇ ਆਰਡਰ ਲੱਭਣ ਲਈ Homekrafted Rider ਨੂੰ ਤੁਹਾਡੇ ਟਿਕਾਣੇ ਦੀ ਲੋੜ ਹੈ। ਸੈਟਿੰਗਾਂ ਵਿੱਚ ਇਸਨੂੰ ਚਾਲੂ ਕਰੋ, ਫਿਰ ਦੁਬਾਰਾ ਕੋਸ਼ਿਸ਼ ਕਰੋ।",
  },
  "duty.noFix": {
    en: "We couldn't get a GPS fix just now. Step outside or near a window and try again.",
    hi: "अभी GPS लोकेशन नहीं मिल पाई। बाहर या खिड़की के पास जाकर दोबारा कोशिश करें।",
    pa: "ਹੁਣੇ GPS ਟਿਕਾਣਾ ਨਹੀਂ ਮਿਲ ਸਕਿਆ। ਬਾਹਰ ਜਾਂ ਖਿੜਕੀ ਕੋਲ ਜਾ ਕੇ ਦੁਬਾਰਾ ਕੋਸ਼ਿਸ਼ ਕਰੋ।",
  },
  "duty.notificationTitle": { en: "You're online", hi: "आप ऑनलाइन हैं", pa: "ਤੁਸੀਂ ਆਨਲਾਈਨ ਹੋ" },
  "duty.notificationBody": {
    en: "Homekrafted Rider is using your location to send you nearby orders.",
    hi: "Homekrafted Rider आपको नज़दीकी ऑर्डर भेजने के लिए आपकी लोकेशन इस्तेमाल कर रहा है।",
    pa: "Homekrafted Rider ਤੁਹਾਨੂੰ ਨੇੜਲੇ ਆਰਡਰ ਭੇਜਣ ਲਈ ਤੁਹਾਡਾ ਟਿਕਾਣਾ ਵਰਤ ਰਿਹਾ ਹੈ।",
  },
  "duty.genericError": {
    en: "Something went wrong. Please try again.",
    hi: "कुछ गड़बड़ हो गई। कृपया दोबारा कोशिश करें।",
    pa: "ਕੁਝ ਗਲਤ ਹੋ ਗਿਆ। ਕਿਰਪਾ ਕਰਕੇ ਦੁਬਾਰਾ ਕੋਸ਼ਿਸ਼ ਕਰੋ।",
  },

  // ---- background-location disclosure -----------------------------------
  // Google Play's prominent-disclosure text (docs/RIDER-PLAY-LISTING.md §4.3). Every clause is
  // something the product does, checked against the code on 2026-09-26:
  //  - "offer you deliveries near where you are": dispatch ranks by the rider's latest position
  //    (`server/src/rider/dispatch.ts`); "your latest position if you press SOS": `rider-sos.service.ts`;
  //    "the route of one delivery": staff read a job's pings (`admin/riders/deliveries.service.ts`).
  //  - "not shown to buyers or kitchens": `mapDeliveryForBuyer` / `mapDeliveryForSeller` return no position.
  //  - "30 days": `PING_RETENTION_DAYS` (`server/src/rider/location-retention.service.ts`), pinned by
  //    `test/disclosureCopy.spec.ts`, which reads the number from the server file.
  // There is deliberately NO claim about buyers seeing an ETA (none exists) or about checking arrival
  // (that is a one-off foreground read, not the background trail).
  //
  // HINDI AND PUNJABI ARE UNREVIEWED. They were written as faithful plain translations of exactly the
  // English sentences, by the app agent, and have NOT been read by a native speaker. `disclosure.*` in
  // `pa` is required by `test/i18n.spec.ts`; a person who reads both languages must check them before
  // the listing is submitted. The same goes for `status.underReviewBody` and `data.copyBody` below.
  "disclosure.title": { en: "Using your location", hi: "आपकी लोकेशन का उपयोग", pa: "ਤੁਹਾਡੇ ਟਿਕਾਣੇ ਦੀ ਵਰਤੋਂ" },
  "disclosure.what": {
    en: "What we collect",
    hi: "हम क्या इकट्ठा करते हैं",
    pa: "ਅਸੀਂ ਕੀ ਇਕੱਠਾ ਕਰਦੇ ਹਾਂ",
  },
  "disclosure.whatBody": {
    en: "Your precise location, in the background — when the app is closed or your screen is off.",
    hi: "आपकी सटीक लोकेशन, बैकग्राउंड में — जब ऐप बंद हो या आपकी स्क्रीन बंद हो।",
    pa: "ਤੁਹਾਡਾ ਸਹੀ ਟਿਕਾਣਾ, ਬੈਕਗ੍ਰਾਊਂਡ ਵਿੱਚ — ਜਦੋਂ ਐਪ ਬੰਦ ਹੋਵੇ ਜਾਂ ਤੁਹਾਡੀ ਸਕਰੀਨ ਬੰਦ ਹੋਵੇ।",
  },
  "disclosure.when": { en: "When", hi: "कब", pa: "ਕਦੋਂ" },
  "disclosure.whenBody": {
    en: "Only while you're online, or on a delivery. Never while you're offline.",
    hi: "केवल तब जब आप ऑनलाइन हों, या डिलीवरी पर हों। ऑफ़लाइन होने पर कभी नहीं।",
    pa: "ਸਿਰਫ਼ ਉਦੋਂ ਜਦੋਂ ਤੁਸੀਂ ਆਨਲਾਈਨ ਹੋ, ਜਾਂ ਡਿਲੀਵਰੀ 'ਤੇ ਹੋ। ਆਫਲਾਈਨ ਹੋਣ 'ਤੇ ਕਦੇ ਨਹੀਂ।",
  },
  "disclosure.why": {
    en: "What it's used for",
    hi: "इसका उपयोग किसलिए होता है",
    pa: "ਇਸਦੀ ਵਰਤੋਂ ਕਿਸ ਲਈ ਹੁੰਦੀ ਹੈ",
  },
  "disclosure.whyBody": {
    en: "To offer you deliveries near where you are; to send your latest position if you press SOS; and so our team can see the route of one delivery if something goes wrong.",
    hi: "आपके नज़दीक की डिलीवरी आपको देने के लिए; SOS दबाने पर आपकी ताज़ा लोकेशन भेजने के लिए; और ताकि कुछ गलत होने पर हमारी टीम किसी एक डिलीवरी का रास्ता देख सके।",
    pa: "ਤੁਹਾਨੂੰ ਤੁਹਾਡੇ ਨੇੜੇ ਦੀਆਂ ਡਿਲੀਵਰੀਆਂ ਦੇਣ ਲਈ; SOS ਦਬਾਉਣ 'ਤੇ ਤੁਹਾਡਾ ਤਾਜ਼ਾ ਟਿਕਾਣਾ ਭੇਜਣ ਲਈ; ਅਤੇ ਤਾਂ ਜੋ ਕੁਝ ਗਲਤ ਹੋਣ 'ਤੇ ਸਾਡੀ ਟੀਮ ਕਿਸੇ ਇੱਕ ਡਿਲੀਵਰੀ ਦਾ ਰਸਤਾ ਦੇਖ ਸਕੇ।",
  },
  "disclosure.who": { en: "Who sees it", hi: "इसे कौन देखता है", pa: "ਇਸਨੂੰ ਕੌਣ ਦੇਖਦਾ ਹੈ" },
  "disclosure.whoBody": {
    en: "Homekrafted staff who dispatch orders and handle safety alerts. It is not shown to buyers or kitchens. The location trail we save is deleted after 30 days.",
    hi: "Homekrafted के वे कर्मचारी जो ऑर्डर भेजने का काम करते हैं और सुरक्षा अलर्ट संभालते हैं। यह खरीदारों या रसोई चलाने वालों को नहीं दिखाई जाती। हम जो लोकेशन ट्रेल सहेजते हैं, वह 30 दिन बाद मिटा दिया जाता है।",
    pa: "Homekrafted ਦਾ ਉਹ ਸਟਾਫ਼ ਜੋ ਆਰਡਰ ਭੇਜਣ ਦਾ ਕੰਮ ਕਰਦਾ ਹੈ ਅਤੇ ਸੁਰੱਖਿਆ ਅਲਰਟ ਸੰਭਾਲਦਾ ਹੈ। ਇਹ ਖਰੀਦਦਾਰਾਂ ਜਾਂ ਰਸੋਈ ਚਲਾਉਣ ਵਾਲਿਆਂ ਨੂੰ ਨਹੀਂ ਦਿਖਾਈ ਜਾਂਦੀ। ਅਸੀਂ ਜੋ ਟਿਕਾਣੇ ਦਾ ਰਿਕਾਰਡ ਸੰਭਾਲਦੇ ਹਾਂ, ਉਹ 30 ਦਿਨਾਂ ਬਾਅਦ ਮਿਟਾ ਦਿੱਤਾ ਜਾਂਦਾ ਹੈ।",
  },
  "disclosure.stops": {
    en: "It stops the moment you go offline.",
    hi: "आपके ऑफ़लाइन होते ही यह बंद हो जाता है।",
    pa: "ਤੁਹਾਡੇ ਆਫਲਾਈਨ ਹੁੰਦੇ ਹੀ ਇਹ ਬੰਦ ਹੋ ਜਾਂਦਾ ਹੈ।",
  },
  "disclosure.continue": { en: "Continue", hi: "जारी रखें", pa: "ਜਾਰੀ ਰੱਖੋ" },
  "disclosure.notNow": { en: "Not now", hi: "अभी नहीं", pa: "ਹੁਣੇ ਨਹੀਂ" },

  // ---- permission health check -------------------------------------------
  "permissions.title": { en: "App permissions", hi: "ऐप की अनुमतियां", pa: "ਐਪ ਦੀਆਂ ਇਜਾਜ਼ਤਾਂ" },
  "permissions.locationAlways": { en: "Location — always", hi: "लोकेशन — हमेशा", pa: "ਟਿਕਾਣਾ — ਹਮੇਸ਼ਾ" },
  "permissions.locationAlwaysBody": {
    en: "Needed to send you orders and track a delivery, even with the screen off.",
    hi: "आपको ऑर्डर भेजने और स्क्रीन बंद होने पर भी डिलीवरी ट्रैक करने के लिए ज़रूरी है।",
    pa: "ਤੁਹਾਨੂੰ ਆਰਡਰ ਭੇਜਣ ਅਤੇ ਸਕਰੀਨ ਬੰਦ ਹੋਣ 'ਤੇ ਵੀ ਡਿਲੀਵਰੀ ਟਰੈਕ ਕਰਨ ਲਈ ਜ਼ਰੂਰੀ ਹੈ।",
  },
  "permissions.notifications": { en: "Notifications", hi: "सूचनाएं", pa: "ਸੂਚਨਾਵਾਂ" },
  "permissions.notificationsBody": {
    en: "So a new order rings even when the app isn't open in front of you.",
    hi: "ताकि नया ऑर्डर तब भी बजे जब ऐप आपके सामने खुला न हो।",
    pa: "ਤਾਂ ਜੋ ਨਵਾਂ ਆਰਡਰ ਉਦੋਂ ਵੀ ਵੱਜੇ ਜਦੋਂ ਐਪ ਤੁਹਾਡੇ ਸਾਹਮਣੇ ਖੁੱਲ੍ਹਾ ਨਾ ਹੋਵੇ।",
  },
  "permissions.battery": { en: "Battery optimisation", hi: "बैटरी ऑप्टिमाइज़ेशन", pa: "ਬੈਟਰੀ ਅਨੁਕੂਲਨ" },
  "permissions.batteryBody": {
    en: "Recommended — some phones slow down location updates in the background to save battery, which can delay an order reaching you.",
    hi: "सुझाव दिया जाता है — कुछ फ़ोन बैटरी बचाने के लिए बैकग्राउंड में लोकेशन अपडेट धीमी कर देते हैं, जिससे ऑर्डर आप तक पहुंचने में देरी हो सकती है।",
    pa: "ਸਿਫ਼ਾਰਸ਼ ਕੀਤੀ ਜਾਂਦੀ ਹੈ — ਕੁਝ ਫ਼ੋਨ ਬੈਟਰੀ ਬਚਾਉਣ ਲਈ ਬੈਕਗ੍ਰਾਊਂਡ ਵਿੱਚ ਟਿਕਾਣਾ ਅੱਪਡੇਟ ਹੌਲੀ ਕਰ ਦਿੰਦੇ ਹਨ, ਜਿਸ ਨਾਲ ਆਰਡਰ ਤੁਹਾਡੇ ਤੱਕ ਪਹੁੰਚਣ ਵਿੱਚ ਦੇਰੀ ਹੋ ਸਕਦੀ ਹੈ।",
  },
  "permissions.stateGranted": { en: "On", hi: "चालू", pa: "ਚਾਲੂ" },
  "permissions.stateDenied": { en: "Off", hi: "बंद", pa: "ਬੰਦ" },
  "permissions.stateUndetermined": { en: "Not asked yet", hi: "अभी नहीं पूछा गया", pa: "ਹਾਲੇ ਨਹੀਂ ਪੁੱਛਿਆ" },
  "permissions.fix": { en: "Fix", hi: "ठीक करें", pa: "ਠੀਕ ਕਰੋ" },
  "permissions.allow": { en: "Allow", hi: "अनुमति दें", pa: "ਇਜਾਜ਼ਤ ਦਿਓ" },
  "permissions.turnOn": { en: "Turn off battery optimisation", hi: "बैटरी ऑप्टिमाइज़ेशन बंद करें", pa: "ਬੈਟਰੀ ਅਨੁਕੂਲਨ ਬੰਦ ਕਰੋ" },

  // ---- offer modal -------------------------------------------------------
  "offers.newOrder": { en: "New delivery", hi: "नई डिलीवरी", pa: "ਨਵੀਂ ਡਿਲੀਵਰੀ" },
  "offers.pickupFrom": { en: "Pickup from", hi: "यहां से उठाना है", pa: "ਇੱਥੋਂ ਚੁੱਕਣਾ ਹੈ" },
  "offers.dropAt": { en: "Deliver to", hi: "यहां पहुंचाना है", pa: "ਇੱਥੇ ਪਹੁੰਚਾਉਣਾ ਹੈ" },
  "offers.distanceToPickup": { en: "Distance to pickup", hi: "पिकअप तक दूरी", pa: "ਪਿਕਅੱਪ ਤੱਕ ਦੂਰੀ" },
  "offers.tripDistance": { en: "Trip distance", hi: "यात्रा की दूरी", pa: "ਸਫ਼ਰ ਦੀ ਦੂਰੀ" },
  "offers.youEarn": { en: "You earn", hi: "आपकी कमाई", pa: "ਤੁਹਾਡੀ ਕਮਾਈ" },
  "offers.codBadge": { en: "Cash on delivery", hi: "कैश ऑन डिलीवरी", pa: "ਕੈਸ਼ ਆਨ ਡਿਲੀਵਰੀ" },
  "offers.timeLeft": { en: "Time left", hi: "बचा हुआ समय", pa: "ਬਚਿਆ ਸਮਾਂ" },
  "offers.accept": { en: "Accept", hi: "स्वीकार करें", pa: "ਮਨਜ਼ੂਰ ਕਰੋ" },
  "offers.decline": { en: "Decline", hi: "अस्वीकार करें", pa: "ਇਨਕਾਰ ਕਰੋ" },
  "offers.accepting": { en: "Accepting…", hi: "स्वीकार किया जा रहा है…", pa: "ਮਨਜ਼ੂਰ ਕੀਤਾ ਜਾ ਰਿਹਾ ਹੈ…" },
  "offers.expired": { en: "This offer has expired.", hi: "यह ऑफ़र समाप्त हो गया है।", pa: "ਇਹ ਪੇਸ਼ਕਸ਼ ਖਤਮ ਹੋ ਗਈ ਹੈ।" },

  // ---- job stepper -------------------------------------------------------
  "job.title": { en: "Delivery", hi: "डिलीवरी", pa: "ਡਿਲੀਵਰੀ" },
  "job.pickupSection": { en: "Pickup", hi: "पिकअप", pa: "ਪਿਕਅੱਪ" },
  "job.dropSection": { en: "Drop-off", hi: "डिलीवरी", pa: "ਡਿਲੀਵਰੀ" },
  "job.arrivePickup": { en: "Arrived at pickup", hi: "पिकअप पर पहुंच गए", pa: "ਪਿਕਅੱਪ 'ਤੇ ਪਹੁੰਚ ਗਏ" },
  "job.arriveDrop": { en: "Arrived", hi: "पहुंच गए", pa: "ਪਹੁੰਚ ਗਏ" },
  "job.takePickupPhoto": { en: "Photo of the parcel", hi: "पार्सल की फ़ोटो", pa: "ਪਾਰਸਲ ਦੀ ਫੋਟੋ" },
  "job.takeDropPhoto": { en: "Photo at the door", hi: "दरवाज़े पर फ़ोटो", pa: "ਦਰਵਾਜ਼ੇ 'ਤੇ ਫੋਟੋ" },
  "job.confirmPickedUp": { en: "Picked up", hi: "उठा लिया", pa: "ਚੁੱਕ ਲਿਆ" },
  "job.deliveryCode": { en: "Delivery code", hi: "डिलीवरी कोड", pa: "ਡਿਲੀਵਰੀ ਕੋਡ" },
  "job.deliveryCodeHelp": {
    en: "Ask the buyer for their 4-digit code and enter it here.",
    hi: "खरीदार से उनका 4 अंकों का कोड पूछें और यहां डालें।",
    pa: "ਖਰੀਦਦਾਰ ਤੋਂ ਉਹਨਾਂ ਦਾ 4 ਅੰਕਾਂ ਵਾਲਾ ਕੋਡ ਪੁੱਛੋ ਅਤੇ ਇੱਥੇ ਪਾਓ।",
  },
  "job.codToCollect": { en: "Cash to collect", hi: "इकट्ठा करने के लिए नकद", pa: "ਇਕੱਠੀ ਕਰਨ ਵਾਲੀ ਨਕਦੀ" },
  "job.codConfirm": {
    en: "I have collected this amount in cash",
    hi: "मैंने यह राशि नकद में ले ली है",
    pa: "ਮੈਂ ਇਹ ਰਕਮ ਨਕਦ ਲੈ ਲਈ ਹੈ",
  },
  "job.confirmDelivery": { en: "Confirm delivery", hi: "डिलीवरी की पुष्टि करें", pa: "ਡਿਲੀਵਰੀ ਦੀ ਪੁਸ਼ਟੀ ਕਰੋ" },
  "job.cantDeliver": { en: "Can't deliver", hi: "डिलीवर नहीं कर पा रहे", pa: "ਡਿਲੀਵਰ ਨਹੀਂ ਹੋ ਪਾ ਰਿਹਾ" },
  "job.cantDeliverTitle": { en: "Trying to reach the buyer", hi: "खरीदार से संपर्क करने की कोशिश", pa: "ਖਰੀਦਦਾਰ ਨਾਲ ਸੰਪਰਕ ਕਰਨ ਦੀ ਕੋਸ਼ਿਸ਼" },
  "job.cantDeliverBody": {
    en: "Call the buyer first. If there's no answer, wait 10 minutes before marking them unavailable.",
    hi: "पहले खरीदार को कॉल करें। जवाब न मिले तो अनुपलब्ध बताने से पहले 10 मिनट इंतज़ार करें।",
    pa: "ਪਹਿਲਾਂ ਖਰੀਦਦਾਰ ਨੂੰ ਕਾਲ ਕਰੋ। ਜਵਾਬ ਨਾ ਮਿਲੇ ਤਾਂ ਅਣਉਪਲਬਧ ਦੱਸਣ ਤੋਂ ਪਹਿਲਾਂ 10 ਮਿੰਟ ਉਡੀਕ ਕਰੋ।",
  },
  "job.callBuyer": { en: "Call buyer", hi: "खरीदार को कॉल करें", pa: "ਖਰੀਦਦਾਰ ਨੂੰ ਕਾਲ ਕਰੋ" },
  "job.waitBeforeUnavailable": {
    en: "You can mark them unavailable once this reaches zero.",
    hi: "यह शून्य होने पर आप उन्हें अनुपलब्ध बता सकते हैं।",
    pa: "ਇਹ ਜ਼ੀਰੋ ਹੋਣ 'ਤੇ ਤੁਸੀਂ ਉਹਨਾਂ ਨੂੰ ਅਣਉਪਲਬਧ ਦੱਸ ਸਕਦੇ ਹੋ।",
  },
  "job.doorPhoto": { en: "Photo of the door", hi: "दरवाज़े की फ़ोटो", pa: "ਦਰਵਾਜ਼ੇ ਦੀ ਫੋਟੋ" },
  "job.markUnavailable": { en: "Mark customer unavailable", hi: "ग्राहक को अनुपलब्ध बताएं", pa: "ਗਾਹਕ ਨੂੰ ਅਣਉਪਲਬਧ ਦੱਸੋ" },
  "job.cancelCantDeliver": { en: "Back to delivery", hi: "डिलीवरी पर वापस जाएं", pa: "ਡਿਲੀਵਰੀ 'ਤੇ ਵਾਪਸ ਜਾਓ" },
  "job.noActiveJob": {
    en: "You don't have an active delivery right now.",
    hi: "अभी आपकी कोई चालू डिलीवरी नहीं है।",
    pa: "ਹੁਣੇ ਤੁਹਾਡੀ ਕੋਈ ਚੱਲ ਰਹੀ ਡਿਲੀਵਰੀ ਨਹੀਂ ਹੈ।",
  },
  "job.backHome": { en: "Back to home", hi: "होम पर वापस जाएं", pa: "ਹੋਮ 'ਤੇ ਵਾਪਸ ਜਾਓ" },
  "job.deliveredTitle": { en: "Delivered", hi: "डिलीवर हो गया", pa: "ਡਿਲੀਵਰ ਹੋ ਗਿਆ" },
  "job.deliveredBody": {
    en: "Nice work. This delivery is complete.",
    hi: "बढ़िया काम। यह डिलीवरी पूरी हो गई।",
    pa: "ਵਧੀਆ ਕੰਮ। ਇਹ ਡਿਲੀਵਰੀ ਪੂਰੀ ਹੋ ਗਈ।",
  },
  "job.failedTitle": { en: "Marked undeliverable", hi: "अडिलीवरेबल के रूप में चिह्नित", pa: "ਅਣ-ਡਿਲੀਵਰ ਵਜੋਂ ਦਰਜ" },
  "job.failedBody": {
    en: "Support will follow up on this order.",
    hi: "इस ऑर्डर पर सहायता टीम आगे कार्रवाई करेगी।",
    pa: "ਇਸ ਆਰਡਰ 'ਤੇ ਸਹਾਇਤਾ ਟੀਮ ਅੱਗੇ ਕਾਰਵਾਈ ਕਰੇਗੀ।",
  },
  "job.payLabel": { en: "Pay", hi: "भुगतान", pa: "ਭੁਗਤਾਨ" },

  // ---- SOS -----------------------------------------------------------
  "sos.button": { en: "SOS", hi: "SOS", pa: "SOS" },
  "sos.hint": {
    en: "Alerts Homekrafted support with your location",
    hi: "आपकी लोकेशन के साथ Homekrafted सहायता को सूचित करता है",
    pa: "ਤੁਹਾਡੇ ਟਿਕਾਣੇ ਨਾਲ Homekrafted ਸਹਾਇਤਾ ਨੂੰ ਸੂਚਿਤ ਕਰਦਾ ਹੈ",
  },
  "sos.confirmTitle": { en: "Send an SOS?", hi: "SOS भेजें?", pa: "SOS ਭੇਜਣਾ ਹੈ?" },
  "sos.confirmBody": {
    en: "This alerts Homekrafted support with your current location right away.",
    hi: "यह तुरंत आपकी मौजूदा लोकेशन के साथ Homekrafted सहायता को सूचित करता है।",
    pa: "ਇਹ ਤੁਰੰਤ ਤੁਹਾਡੇ ਮੌਜੂਦਾ ਟਿਕਾਣੇ ਨਾਲ Homekrafted ਸਹਾਇਤਾ ਨੂੰ ਸੂਚਿਤ ਕਰਦਾ ਹੈ।",
  },
  "sos.send": { en: "Send SOS", hi: "SOS भेजें", pa: "SOS ਭੇਜੋ" },
  "sos.sending": { en: "Sending…", hi: "भेजा जा रहा है…", pa: "ਭੇਜਿਆ ਜਾ ਰਿਹਾ ਹੈ…" },
  "sos.sendingHint": {
    en: "If you need help right now, don't wait — call 112.",
    hi: "अगर आपको अभी मदद चाहिए, तो इंतज़ार न करें — 112 पर कॉल करें।",
    pa: "ਜੇ ਤੁਹਾਨੂੰ ਹੁਣੇ ਮਦਦ ਚਾਹੀਦੀ ਹੈ, ਤਾਂ ਉਡੀਕ ਨਾ ਕਰੋ — 112 'ਤੇ ਕਾਲ ਕਰੋ।",
  },
  "sos.sentTitle": {
    en: "Alert sent to Homekrafted",
    hi: "Homekrafted को अलर्ट भेज दिया गया",
    pa: "Homekrafted ਨੂੰ ਅਲਰਟ ਭੇਜ ਦਿੱਤਾ ਗਿਆ",
  },
  "sos.sentBody": {
    en: "Homekrafted support has been alerted. If you're in danger, call for help now.",
    hi: "Homekrafted सहायता को सूचित कर दिया गया है। अगर आप खतरे में हैं, तो अभी मदद के लिए कॉल करें।",
    pa: "Homekrafted ਸਹਾਇਤਾ ਨੂੰ ਸੂਚਿਤ ਕਰ ਦਿੱਤਾ ਗਿਆ ਹੈ। ਜੇ ਤੁਸੀਂ ਖ਼ਤਰੇ ਵਿੱਚ ਹੋ, ਤਾਂ ਹੁਣੇ ਮਦਦ ਲਈ ਕਾਲ ਕਰੋ।",
  },
  "sos.duplicateTitle": {
    en: "Alert already sent a moment ago",
    hi: "अलर्ट अभी कुछ देर पहले ही भेजा जा चुका है",
    pa: "ਅਲਰਟ ਹੁਣੇ ਹੀ ਭੇਜਿਆ ਜਾ ਚੁੱਕਾ ਹੈ",
  },
  "sos.duplicateBody": {
    en: "We already have your alert from the last few minutes, so we haven't sent a second one. If you're in danger, call for help now.",
    hi: "पिछले कुछ मिनटों का आपका अलर्ट हमारे पास पहले से है, इसलिए दूसरा नहीं भेजा। अगर आप खतरे में हैं, तो अभी मदद के लिए कॉल करें।",
    pa: "ਪਿਛਲੇ ਕੁਝ ਮਿੰਟਾਂ ਦਾ ਤੁਹਾਡਾ ਅਲਰਟ ਸਾਡੇ ਕੋਲ ਪਹਿਲਾਂ ਹੀ ਹੈ, ਇਸ ਲਈ ਦੂਜਾ ਨਹੀਂ ਭੇਜਿਆ। ਜੇ ਤੁਸੀਂ ਖ਼ਤਰੇ ਵਿੱਚ ਹੋ, ਤਾਂ ਹੁਣੇ ਮਦਦ ਲਈ ਕਾਲ ਕਰੋ।",
  },
  "sos.callNumber": {
    en: "Call {phone}",
    hi: "{phone} पर कॉल करें",
    pa: "{phone} 'ਤੇ ਕਾਲ ਕਰੋ",
  },
  "sos.tellSupport": {
    en: "Tell support what happened",
    hi: "सहायता को बताएं क्या हुआ",
    pa: "ਸਹਾਇਤਾ ਨੂੰ ਦੱਸੋ ਕੀ ਹੋਇਆ",
  },
  "sos.failedTitle": {
    en: "Your alert was NOT sent",
    hi: "आपका अलर्ट नहीं भेजा गया",
    pa: "ਤੁਹਾਡਾ ਅਲਰਟ ਨਹੀਂ ਭੇਜਿਆ ਗਿਆ",
  },
  "sos.failedBody": {
    en: "We couldn't reach Homekrafted, so nobody has been alerted. If you need help now, call 112.",
    hi: "हम Homekrafted तक नहीं पहुंच पाए, इसलिए किसी को सूचित नहीं किया गया। अगर आपको अभी मदद चाहिए, तो 112 पर कॉल करें।",
    pa: "ਅਸੀਂ Homekrafted ਤੱਕ ਨਹੀਂ ਪਹੁੰਚ ਸਕੇ, ਇਸ ਲਈ ਕਿਸੇ ਨੂੰ ਸੂਚਿਤ ਨਹੀਂ ਕੀਤਾ ਗਿਆ। ਜੇ ਤੁਹਾਨੂੰ ਹੁਣੇ ਮਦਦ ਚਾਹੀਦੀ ਹੈ, ਤਾਂ 112 'ਤੇ ਕਾਲ ਕਰੋ।",
  },

  // ---- earnings tab (R5c) -----------------------------------------------
  "earnings.title": { en: "Earnings", hi: "कमाई", pa: "ਕਮਾਈ" },
  "earnings.today": { en: "Today", hi: "आज" },
  "earnings.week": { en: "This week", hi: "इस हफ़्ते" },
  "earnings.totalLabel": { en: "Total", hi: "कुल" },
  "earnings.deliveriesCount": { en: "deliveries", hi: "डिलीवरी" },
  "earnings.noJobsToday": {
    en: "No deliveries yet today.",
    hi: "आज अभी तक कोई डिलीवरी नहीं हुई।",
  },
  "earnings.noJobsWeek": {
    en: "No deliveries yet this week.",
    hi: "इस हफ़्ते अभी तक कोई डिलीवरी नहीं हुई।",
  },
  "earnings.breakdownBase": { en: "Base", hi: "आधार" },
  "earnings.breakdownDistance": { en: "Distance", hi: "दूरी" },
  "earnings.breakdownWait": { en: "Wait", hi: "प्रतीक्षा" },
  "earnings.breakdownIncentive": { en: "Incentive", hi: "प्रोत्साहन" },
  "earnings.payoutsTitle": { en: "Payouts", hi: "भुगतान" },
  "earnings.noPayouts": {
    en: "No payouts yet — these are generated weekly.",
    hi: "अभी तक कोई भुगतान नहीं हुआ — ये हर हफ़्ते बनते हैं।",
  },
  "earnings.payoutPeriod": { en: "Week of", hi: "इस हफ़्ते का" },
  "earnings.payoutNet": { en: "Net paid", hi: "शुद्ध भुगतान" },
  "earnings.payoutReference": { en: "Reference", hi: "संदर्भ" },
  "earnings.payoutStatus.pending": { en: "Pending", hi: "लंबित" },
  "earnings.payoutStatus.paid": { en: "Paid", hi: "भुगतान हो गया" },
  "earnings.payoutStatus.rejected": { en: "Rejected", hi: "अस्वीकृत" },
  "earnings.loadError": {
    en: "We couldn't load your earnings.",
    hi: "हम आपकी कमाई लोड नहीं कर सके।",
  },

  // ---- cash tab (R5c) -----------------------------------------------------
  "cash.title": { en: "Cash", hi: "नकद", pa: "ਨਕਦ" },
  "cash.balanceLabel": { en: "Cash in hand", hi: "हाथ में नकद", pa: "ਹੱਥ ਵਿੱਚ ਨਕਦ" },
  "cash.limitLabel": { en: "Your limit", hi: "आपकी सीमा", pa: "ਤੁਹਾਡੀ ਸੀਮਾ" },
  "cash.blockedBanner": {
    en: "Deposit cash to get cash-on-delivery orders again. Prepaid offers still arrive.",
    hi: "कैश ऑन डिलीवरी ऑर्डर फिर से पाने के लिए नकद जमा करें। प्रीपेड ऑर्डर अभी भी आते रहेंगे।",
  },
  "cash.depositButton": { en: "Deposit cash", hi: "नकद जमा करें" },
  "cash.deposit.amountTitle": { en: "How much are you depositing?", hi: "आप कितना जमा कर रहे हैं?" },
  "cash.deposit.amountLabel": { en: "Amount (₹)", hi: "राशि (₹)" },
  "cash.deposit.amountHelp": {
    en: "Up to your current cash in hand.",
    hi: "आपके मौजूदा हाथ के नकद तक।",
  },
  "cash.deposit.payTitle": { en: "Pay by UPI", hi: "UPI से भुगतान करें" },
  "cash.deposit.payBody": {
    en: "Send this amount to Homekrafted's UPI ID, then come back and enter the UTR from your payment app.",
    hi: "यह राशि Homekrafted के UPI आईडी पर भेजें, फिर वापस आकर अपने भुगतान ऐप से UTR डालें।",
  },
  "cash.deposit.copy": { en: "Copy", hi: "कॉपी करें" },
  "cash.deposit.copied": { en: "Copied", hi: "कॉपी हो गया" },
  "cash.deposit.openUpiApp": { en: "Open my UPI app", hi: "अपना UPI ऐप खोलें" },
  "cash.deposit.havePaid": { en: "I've paid — enter UTR", hi: "भुगतान कर दिया — UTR डालें" },
  "cash.deposit.noUpiId": {
    en: "Ask support how to deposit — we couldn't load a UPI ID right now.",
    hi: "जमा कैसे करें यह जानने के लिए सहायता से पूछें — अभी UPI आईडी लोड नहीं हो सकी।",
  },
  "cash.deposit.utrTitle": { en: "Enter the UTR", hi: "UTR डालें" },
  "cash.deposit.utrBody": {
    en: "This is the 12-digit reference number your UPI app shows after a successful payment (sometimes called UTR or RRN).",
    hi: "यह 12 अंकों का संदर्भ नंबर है जो सफल भुगतान के बाद आपका UPI ऐप दिखाता है (इसे कभी-कभी UTR या RRN कहा जाता है)।",
  },
  "cash.deposit.utrLabel": { en: "12-digit UTR", hi: "12 अंकों का UTR" },
  "cash.deposit.utrHelp": {
    en: "Digits only, exactly 12.",
    hi: "केवल अंक, ठीक 12।",
  },
  "cash.deposit.submit": { en: "Submit deposit", hi: "जमा सबमिट करें" },
  "cash.depositSuccess": {
    en: "Recorded — we'll verify it and update your balance shortly.",
    hi: "दर्ज हो गया — हम इसे जल्द ही सत्यापित करके आपका बैलेंस अपडेट कर देंगे।",
  },
  "cash.pendingTitle": { en: "Pending deposits", hi: "लंबित जमा" },
  "cash.depositStatus.pending": { en: "Waiting for review", hi: "समीक्षा का इंतज़ार" },
  "cash.depositStatus.verified": { en: "Verified", hi: "सत्यापित" },
  "cash.depositStatus.rejected": { en: "Not accepted", hi: "स्वीकार नहीं किया गया" },
  "cash.ledgerTitle": { en: "History", hi: "इतिहास" },
  "cash.ledgerEmpty": { en: "Nothing here yet.", hi: "अभी यहाँ कुछ नहीं है।" },
  "cash.ledger.cod_collected": { en: "Cash collected", hi: "नकद इकट्ठा किया" },
  "cash.ledger.deposit": { en: "Deposit verified", hi: "जमा सत्यापित" },
  "cash.ledger.payout_deduction": { en: "Deducted from payout", hi: "भुगतान से काटा गया" },
  "cash.ledger.adjustment": { en: "Adjustment", hi: "समायोजन" },
  "cash.settlementTitle": { en: "How you settle cash", hi: "आप नकद कैसे निपटाते हैं" },
  "cash.settlementDeduct": { en: "Deduct from my payout", hi: "मेरे भुगतान से काटें" },
  "cash.settlementDeductBody": {
    en: "The cash you're holding is subtracted from your weekly payout automatically.",
    hi: "आपके पास मौजूद नकद अपने आप आपके साप्ताहिक भुगतान से काट लिया जाता है।",
  },
  "cash.settlementDeposit": { en: "I'll deposit it myself", hi: "मैं खुद जमा करूंगा" },
  "cash.settlementDepositBody": {
    en: "You deposit cash by UPI yourself, on your own schedule. Cash older than 7 days is still deducted from your payout.",
    hi: "आप खुद अपने समय पर UPI से नकद जमा करते हैं। 7 दिन से पुराना नकद अभी भी आपके भुगतान से काटा जाएगा।",
  },
  "cash.settlementSaved": { en: "Saved", hi: "सेव हो गया" },
  "cash.loadError": { en: "We couldn't load your cash details.", hi: "हम आपका नकद विवरण लोड नहीं कर सके।" },

  // ---- account tab (R5c) --------------------------------------------------
  "account.title": { en: "Account", hi: "खाता", pa: "ਖਾਤਾ" },
  "account.profileSection": { en: "Profile", hi: "प्रोफ़ाइल" },
  "account.rideId": { en: "Rider ID", hi: "राइडर आईडी" },
  "account.zone": { en: "Zone", hi: "क्षेत्र" },
  "account.vehicle": { en: "Vehicle", hi: "वाहन" },
  "account.bankUpi": { en: "Payout to", hi: "भुगतान यहाँ" },
  "account.moreSection": { en: "More", hi: "और" },
  "account.idCardLink": { en: "Digital ID card", hi: "डिजिटल आईडी कार्ड" },
  "account.documentsLink": { en: "Documents", hi: "दस्तावेज़" },
  "account.requestChangeSection": { en: "Request a change", hi: "बदलाव का अनुरोध करें" },
  "account.requestChangeBody": {
    en: "Changing your vehicle, bank/UPI details or zone needs a quick check — raise a ticket and we'll help.",
    hi: "अपना वाहन, बैंक/UPI विवरण या क्षेत्र बदलने के लिए एक जांच ज़रूरी है — टिकट बनाएं, हम मदद करेंगे।",
  },
  "account.callSupport": { en: "Call support", hi: "सहायता को कॉल करें" },
  "account.languageSection": { en: "Language", hi: "भाषा" },
  "account.soundSection": { en: "Notification sound", hi: "सूचना की ध्वनि" },
  "account.playTestRing": { en: "Play test ring", hi: "टेस्ट रिंग बजाएं" },
  "account.playingRing": { en: "Ringing…", hi: "बज रहा है…" },
  "account.helpSection": { en: "Help", hi: "सहायता" },
  "account.legalSection": { en: "Legal", hi: "कानूनी" },
  "account.termsLink": { en: "Rider Agreement", hi: "राइडर समझौता" },
  "account.privacyLink": { en: "Privacy Policy", hi: "गोपनीयता नीति" },
  "account.dataSection": { en: "Your data", hi: "आपका डेटा" },

  // ---- account: digital ID card ------------------------------------------
  "idcard.title": { en: "Digital ID card", hi: "डिजिटल आईडी कार्ड" },
  "idcard.subtitle": {
    en: "Show this to a kitchen or a customer if they ask who you are.",
    hi: "अगर कोई रसोई या ग्राहक पूछे कि आप कौन हैं, तो यह दिखाएं।",
  },
  "idcard.status": { en: "Status", hi: "स्थिति" },

  // ---- account: documents -------------------------------------------------
  "documents.accountTitle": { en: "Documents", hi: "दस्तावेज़" },
  "documents.accountSubtitle": {
    en: "Tap any document to retake it.",
    hi: "किसी भी दस्तावेज़ को फिर से लेने के लिए उस पर टैप करें।",
  },
  "documents.loadError": {
    en: "We couldn't load your documents.",
    hi: "हम आपके दस्तावेज़ लोड नहीं कर सके।",
  },

  // ---- account: help -------------------------------------------------------
  "help.title": { en: "Help", hi: "सहायता" },
  "help.faqTitle": { en: "Common questions", hi: "आम सवाल" },
  "help.callSupportBody": {
    en: "For anything else — a payment issue, a stuck order, a document rejection or a problem with the app — raise a ticket and we'll reply here.",
    hi: "किसी भी और बात के लिए — भुगतान की समस्या, अटका हुआ ऑर्डर, दस्तावेज़ अस्वीकृति या ऐप में कोई दिक्कत — टिकट बनाएं, हम यहीं जवाब देंगे।",
  },
  "help.faq.payment.q": { en: "When do I get paid?", hi: "मुझे भुगतान कब मिलता है?" },
  "help.faq.payment.a": {
    en: "Payouts are generated weekly, Monday to Sunday, and usually paid on Wednesday. See the Earnings tab for your payout history.",
    hi: "भुगतान हर हफ़्ते सोमवार से रविवार के लिए बनता है, और आमतौर पर बुधवार को दिया जाता है। अपना भुगतान इतिहास देखने के लिए कमाई टैब देखें।",
  },
  "help.faq.cash.q": { en: "What happens if I go over my cash limit?", hi: "अगर मैं अपनी नकद सीमा पार कर जाऊं तो क्या होगा?" },
  "help.faq.cash.a": {
    en: "You'll stop getting new cash-on-delivery orders until you deposit — prepaid orders keep arriving. Deposit from the Cash tab.",
    hi: "जब तक आप जमा नहीं करते, आपको नए कैश ऑन डिलीवरी ऑर्डर मिलना बंद हो जाएगा — प्रीपेड ऑर्डर आते रहेंगे। नकद टैब से जमा करें।",
  },
  "help.faq.orderIssue.q": { en: "I can't reach a customer — what do I do?", hi: "मैं ग्राहक तक नहीं पहुंच पा रहा — मैं क्या करूं?" },
  "help.faq.orderIssue.a": {
    en: "Use \"Can't deliver\" on the delivery screen. Call the customer first; if there's no answer, wait 10 minutes before marking them unavailable.",
    hi: "डिलीवरी स्क्रीन पर \"डिलीवर नहीं कर पा रहे\" का उपयोग करें। पहले ग्राहक को कॉल करें; कोई जवाब न मिले तो अनुपलब्ध बताने से पहले 10 मिनट इंतज़ार करें।",
  },
  "help.faq.documents.q": { en: "One of my documents was rejected — now what?", hi: "मेरा एक दस्तावेज़ अस्वीकृत हो गया — अब क्या?" },
  "help.faq.documents.a": {
    en: "Open Account → Documents. The reason is shown under that document — retake it and it goes back for review.",
    hi: "खाता → दस्तावेज़ खोलें। उस दस्तावेज़ के नीचे कारण दिखाया गया है — इसे फिर से लें, यह दोबारा समीक्षा के लिए चला जाएगा।",
  },
  "help.faq.accident.q": { en: "I've had an accident or emergency", hi: "मेरा एक्सीडेंट हुआ है या कोई आपातकाल है" },
  "help.faq.accident.a": {
    en: "Use the SOS button on the delivery screen, or call 112 directly. Then contact support once you're safe.",
    hi: "डिलीवरी स्क्रीन पर SOS बटन का उपयोग करें, या सीधे 112 पर कॉल करें। सुरक्षित होने पर सहायता से संपर्क करें।",
  },
  "help.faq.app.q": { en: "The app isn't sending me orders", hi: "ऐप मुझे ऑर्डर नहीं भेज रहा" },
  "help.faq.app.a": {
    en: "Check Account → app permissions — location, notifications and battery optimisation all need to be on while you're online.",
    hi: "खाता → ऐप अनुमतियां जांचें — जब आप ऑनलाइन हों तब टिकाणा, सूचनाएं और बैटरी ऑप्टिमाइज़ेशन सभी चालू होने चाहिए।",
  },
  // ---- legal links (R4) ------------------------------------------------------
  "legal.openFailed": {
    en: "We couldn't open the page from here. You can copy the address below into a browser:",
    hi: "हम यहाँ से पेज नहीं खोल सके। आप नीचे दिया पता ब्राउज़र में कॉपी करके खोल सकते हैं:",
  },
  "legal.loadError": {
    en: "We couldn't load the legal documents.",
    hi: "हम कानूनी दस्तावेज़ लोड नहीं कर सके।",
  },

  // ---- support tickets (R4) --------------------------------------------------
  "support.title": { en: "My support tickets", hi: "मेरे सहायता टिकट" },
  "support.myTickets": { en: "My support tickets", hi: "मेरे सहायता टिकट" },
  "support.newTicket": { en: "Raise a ticket", hi: "टिकट बनाएं" },
  "support.writeToSupport": { en: "Write to support", hi: "सहायता को लिखें" },
  "support.newTitle": { en: "Raise a ticket", hi: "टिकट बनाएं" },
  "support.empty": {
    en: "You haven't raised anything with Homekrafted support yet.",
    hi: "आपने अभी तक Homekrafted सहायता के पास कुछ भी दर्ज नहीं किया है।",
  },
  "support.loadError": {
    en: "We couldn't load your tickets.",
    hi: "हम आपके टिकट लोड नहीं कर सके।",
  },
  "support.threadLoadError": {
    en: "We couldn't load this ticket.",
    hi: "हम यह टिकट लोड नहीं कर सके।",
  },
  "support.categoryQuestion": { en: "What is it about?", hi: "यह किस बारे में है?" },
  "support.category.payout": { en: "Payout or earnings", hi: "भुगतान या कमाई" },
  "support.category.cash_deposit": { en: "Cash or a deposit", hi: "नकद या जमा" },
  "support.category.order_problem": { en: "A problem with an order", hi: "किसी ऑर्डर में समस्या" },
  "support.category.app_problem": { en: "The app isn't working", hi: "ऐप ठीक से काम नहीं कर रहा" },
  "support.category.safety_accident": { en: "Safety or an accident", hi: "सुरक्षा या दुर्घटना" },
  "support.category.account_documents": { en: "My account or documents", hi: "मेरा खाता या दस्तावेज़" },
  "support.category.other": { en: "Something else", hi: "कुछ और" },
  "support.safetyHint": {
    en: "A ticket is read when the support desk is next at their screen — it is not an alert. If you're in danger now, use the SOS button on the delivery screen or call 112.",
    hi: "टिकट तभी पढ़ा जाता है जब सहायता डेस्क अपनी स्क्रीन पर होता है — यह कोई अलर्ट नहीं है। अगर आप अभी खतरे में हैं, तो डिलीवरी स्क्रीन पर SOS बटन दबाएं या 112 पर कॉल करें।",
  },
  "support.messageLabel": { en: "What happened?", hi: "क्या हुआ?" },
  "support.messageHelp": {
    en: "Say what you were doing and what went wrong. Include an order number if there is one.",
    hi: "बताएं कि आप क्या कर रहे थे और क्या गलत हुआ। अगर ऑर्डर नंबर है तो लिखें।",
  },
  "support.send": { en: "Send to support", hi: "सहायता को भेजें" },
  "support.status.open": { en: "Open", hi: "खुला" },
  "support.status.in-progress": { en: "In progress", hi: "प्रगति में" },
  "support.status.resolved": { en: "Resolved", hi: "सुलझ गया" },
  "support.status.closed": { en: "Closed", hi: "बंद" },
  "support.you": { en: "You", hi: "आप" },
  "support.agent": { en: "Homekrafted support", hi: "Homekrafted सहायता" },
  "support.replyLabel": { en: "Your reply", hi: "आपका जवाब" },
  "support.reply": { en: "Send reply", hi: "जवाब भेजें" },
  "support.sending": { en: "Sending your message…", hi: "आपका संदेश भेजा जा रहा है…" },
  "support.resolvedNote": {
    en: "This ticket is marked resolved. Send a message if it isn't sorted and we'll reopen it.",
    hi: "यह टिकट सुलझा हुआ दर्ज है। अगर बात नहीं बनी है तो संदेश भेजें, हम इसे फिर खोल देंगे।",
  },
  "support.askAboutCash": {
    en: "A question about cash or a deposit? Ask support",
    hi: "नकद या जमा के बारे में सवाल है? सहायता से पूछें",
  },
  "support.askAboutPayout": {
    en: "A question about a payout? Ask support",
    hi: "भुगतान के बारे में सवाल है? सहायता से पूछें",
  },

  // ---- your data (R4) ----------------------------------------------------------
  "data.title": { en: "Your data", hi: "आपका डेटा" },
  "data.loadError": { en: "We couldn't load your account details.", hi: "हम आपके खाते का विवरण लोड नहीं कर सके।" },
  "data.copyTitle": { en: "Get a copy of my data", hi: "मेरे डेटा की कॉपी पाएं" },
  // Written from what `GET /rider/me/export` actually carries
  // (`server/src/rider/rider-export.mapper.ts`) and worded like the privacy policy's section 7
  // (`client/lib/rider-legal/privacy.ts`): profile, consents, document statuses, deliveries with AREA
  // labels only, WHEN each pickup and drop-off photo was taken (no place — the server records none
  // with a proof photo; the photos themselves are not in the file), cash entries, deposits, payouts,
  // SOS alerts with their positions, support tickets, the phones registered for notifications (app
  // version and when last seen — never the token), the last position the app saw plus a SUMMARY of the
  // location trail. The full trail and the KYC photographs are not in the file — the file itself says to
  // ask support for them. Say only that; the pickup/drop-off photos are not offered on request.
  // hi/pa are UNREVIEWED by a native speaker (see the note above `disclosure.title`).
  "data.copyBody": {
    en: "We'll gather what we hold about you: your profile, consents and document statuses; your deliveries (areas only), cash entries, deposits and payouts; your SOS alerts with the positions they were sent from; your support tickets; the phones registered for notifications, with the app version each runs and when it was last seen; the last position the app saw; a summary of your location trail; and when each pickup and drop-off photo was taken. Then we'll open your phone's share sheet so you can save it or send it to yourself. The full location trail and your KYC photographs aren't in the copy — you can ask support for them. It also leaves out other people's details, like customers' names, phone numbers and addresses, the pickup and drop-off photos themselves, and the notification tokens for your phones, which work like a password.",
    hi: "हमारे पास आपके बारे में जो कुछ है, हम उसे इकट्ठा करेंगे: आपकी प्रोफ़ाइल, सहमतियाँ और दस्तावेज़ों की स्थिति; आपकी डिलीवरी (सिर्फ़ इलाके), नकद की प्रविष्टियाँ, जमा और भुगतान; आपके SOS अलर्ट और वे जगहें जहाँ से वे भेजे गए; आपके सहायता टिकट; सूचनाओं के लिए रजिस्टर किए गए आपके फ़ोन, हर एक पर ऐप का कौन-सा वर्ज़न है और वह आख़िरी बार कब दिखा; ऐप ने आख़िरी बार आपकी जो लोकेशन देखी; आपके लोकेशन ट्रेल का सारांश; और हर पिकअप व डिलीवरी फ़ोटो कब ली गई। फिर हम आपके फ़ोन की शेयर शीट खोलेंगे, ताकि आप उसे सेव कर सकें या खुद को भेज सकें। पूरा लोकेशन ट्रेल और आपके KYC फ़ोटो कॉपी में नहीं होते — इनके लिए आप सहायता से कह सकते हैं। दूसरों की जानकारी भी इसमें नहीं होती, जैसे ग्राहकों के नाम, फ़ोन नंबर और पते; पिकअप व डिलीवरी की फ़ोटो भी नहीं होतीं, और आपके फ़ोन के सूचना टोकन भी नहीं, जो पासवर्ड की तरह काम करते हैं।",
    pa: "ਸਾਡੇ ਕੋਲ ਤੁਹਾਡੇ ਬਾਰੇ ਜੋ ਕੁਝ ਹੈ, ਅਸੀਂ ਉਹ ਇਕੱਠਾ ਕਰਾਂਗੇ: ਤੁਹਾਡੀ ਪ੍ਰੋਫਾਈਲ, ਸਹਿਮਤੀਆਂ ਅਤੇ ਦਸਤਾਵੇਜ਼ਾਂ ਦੀ ਸਥਿਤੀ; ਤੁਹਾਡੀਆਂ ਡਿਲੀਵਰੀਆਂ (ਸਿਰਫ਼ ਇਲਾਕੇ), ਨਕਦ ਦੀਆਂ ਐਂਟਰੀਆਂ, ਜਮ੍ਹਾਂ ਅਤੇ ਭੁਗਤਾਨ; ਤੁਹਾਡੇ SOS ਅਲਰਟ ਅਤੇ ਉਹ ਥਾਵਾਂ ਜਿੱਥੋਂ ਉਹ ਭੇਜੇ ਗਏ; ਤੁਹਾਡੀਆਂ ਸਹਾਇਤਾ ਟਿਕਟਾਂ; ਸੂਚਨਾਵਾਂ ਲਈ ਰਜਿਸਟਰ ਕੀਤੇ ਤੁਹਾਡੇ ਫ਼ੋਨ, ਹਰ ਇੱਕ ਉੱਤੇ ਐਪ ਦਾ ਕਿਹੜਾ ਵਰਜ਼ਨ ਹੈ ਅਤੇ ਉਹ ਆਖਰੀ ਵਾਰ ਕਦੋਂ ਦਿਖਿਆ; ਐਪ ਨੇ ਆਖਰੀ ਵਾਰ ਤੁਹਾਡਾ ਜੋ ਟਿਕਾਣਾ ਵੇਖਿਆ; ਤੁਹਾਡੇ ਟਿਕਾਣੇ ਦੇ ਰਿਕਾਰਡ ਦਾ ਸਾਰ; ਅਤੇ ਹਰ ਪਿਕਅੱਪ ਤੇ ਡਿਲੀਵਰੀ ਫੋਟੋ ਕਦੋਂ ਖਿੱਚੀ ਗਈ। ਫਿਰ ਅਸੀਂ ਤੁਹਾਡੇ ਫ਼ੋਨ ਦੀ ਸ਼ੇਅਰ ਸ਼ੀਟ ਖੋਲ੍ਹਾਂਗੇ, ਤਾਂ ਜੋ ਤੁਸੀਂ ਇਸਨੂੰ ਸੇਵ ਕਰ ਸਕੋ ਜਾਂ ਆਪਣੇ ਆਪ ਨੂੰ ਭੇਜ ਸਕੋ। ਪੂਰਾ ਟਿਕਾਣਾ ਰਿਕਾਰਡ ਅਤੇ ਤੁਹਾਡੀਆਂ KYC ਫੋਟੋਆਂ ਕਾਪੀ ਵਿੱਚ ਨਹੀਂ ਹੁੰਦੀਆਂ — ਇਨ੍ਹਾਂ ਲਈ ਤੁਸੀਂ ਸਹਾਇਤਾ ਨੂੰ ਕਹਿ ਸਕਦੇ ਹੋ। ਦੂਜਿਆਂ ਦੀ ਜਾਣਕਾਰੀ ਵੀ ਇਸ ਵਿੱਚ ਨਹੀਂ ਹੁੰਦੀ, ਜਿਵੇਂ ਗਾਹਕਾਂ ਦੇ ਨਾਮ, ਫ਼ੋਨ ਨੰਬਰ ਅਤੇ ਪਤੇ; ਪਿਕਅੱਪ ਤੇ ਡਿਲੀਵਰੀ ਦੀਆਂ ਫੋਟੋਆਂ ਵੀ ਨਹੀਂ ਹੁੰਦੀਆਂ, ਅਤੇ ਤੁਹਾਡੇ ਫ਼ੋਨਾਂ ਦੇ ਸੂਚਨਾ ਟੋਕਨ ਵੀ ਨਹੀਂ, ਜੋ ਪਾਸਵਰਡ ਵਾਂਗ ਕੰਮ ਕਰਦੇ ਹਨ।",
  },
  "data.copyButton": { en: "Get a copy of my data", hi: "मेरे डेटा की कॉपी पाएं" },
  "data.copying": { en: "Preparing your copy…", hi: "आपकी कॉपी तैयार की जा रही है…" },
  "data.copyReady": {
    en: "Your copy is ready to save or send from the share sheet.",
    hi: "आपकी कॉपी शेयर शीट से सेव या भेजने के लिए तैयार है।",
  },
  "data.copyDismissed": {
    en: "Nothing was saved — the share sheet was closed. You can get a copy again whenever you like.",
    hi: "कुछ सेव नहीं हुआ — शेयर शीट बंद कर दी गई। आप जब चाहें फिर से कॉपी पा सकते हैं।",
  },
  "data.exportThrottled": {
    en: "You can only ask for a copy of your data a few times an hour. Please try again later.",
    hi: "आप एक घंटे में केवल कुछ ही बार अपने डेटा की कॉपी मांग सकते हैं। कृपया बाद में फिर कोशिश करें।",
  },
  "data.exportShareFailed": {
    en: "We prepared your data, but your phone couldn't open the share sheet — your copy may be too large for it. Try again, or raise a ticket and we'll help.",
    hi: "हमने आपका डेटा तैयार कर लिया, पर आपका फ़ोन शेयर शीट नहीं खोल सका — हो सकता है आपकी कॉपी उसके लिए बहुत बड़ी हो। फिर कोशिश करें, या टिकट बनाएं, हम मदद करेंगे।",
  },
  "data.shareTitle": { en: "My Homekrafted Rider data", hi: "मेरा Homekrafted Rider डेटा" },
  "data.deleteTitle": { en: "Delete my account", hi: "मेरा खाता हटाएं" },
  "data.deleteBody": {
    en: "If you ask us to delete your account, you'll go offline straight away and won't get new orders. An admin then completes the request. Some records we are required to keep will be retained. We can't take the request while you owe cash, have a delivery in progress, or have a payout or cash deposit waiting — if that's the case we'll tell you exactly which. You can cancel the request here until an admin completes it.",
    hi: "अगर आप अपना खाता हटाने को कहते हैं, तो आप तुरंत ऑफ़लाइन हो जाएंगे और नए ऑर्डर नहीं मिलेंगे। इसके बाद एक एडमिन अनुरोध पूरा करता है। कुछ रिकॉर्ड जिन्हें रखना हमारे लिए ज़रूरी है, रखे जाएंगे। जब तक आप पर नकद बकाया है, कोई डिलीवरी चल रही है, या कोई भुगतान या नकद जमा लंबित है, तब तक हम अनुरोध नहीं ले सकते — ऐसा होने पर हम ठीक-ठीक बताएंगे कि कौन सा। एडमिन के पूरा करने तक आप यहाँ अनुरोध रद्द कर सकते हैं।",
  },
  "data.deleteButton": { en: "Delete my account", hi: "मेरा खाता हटाएं" },
  "data.confirmTitle": { en: "Ask us to delete your account?", hi: "क्या आप हमसे अपना खाता हटाने को कहना चाहते हैं?" },
  "data.confirmBody": {
    en: "You'll go offline now and won't get orders until you cancel this request. Some records we are required to keep will be retained.",
    hi: "आप अभी ऑफ़लाइन हो जाएंगे और जब तक आप यह अनुरोध रद्द नहीं करते, ऑर्डर नहीं मिलेंगे। कुछ रिकॉर्ड जिन्हें रखना हमारे लिए ज़रूरी है, रखे जाएंगे।",
  },
  "data.reasonLabel": { en: "Why are you leaving? (optional)", hi: "आप क्यों जा रहे हैं? (वैकल्पिक)" },
  "data.keepAccount": { en: "Keep my account", hi: "मेरा खाता रखें" },
  "data.confirmRequest": { en: "Yes, request deletion", hi: "हाँ, हटाने का अनुरोध करें" },
  "data.requestedOn": { en: "Requested on {date}", hi: "{date} को अनुरोध किया" },
  "data.requestedBody": {
    en: "You're offline and won't get orders while this request is open. An admin will complete it; some records we are required to keep will be retained.",
    hi: "यह अनुरोध खुला रहने तक आप ऑफ़लाइन हैं और ऑर्डर नहीं मिलेंगे। एडमिन इसे पूरा करेगा; कुछ रिकॉर्ड जिन्हें रखना हमारे लिए ज़रूरी है, रखे जाएंगे।",
  },
  "data.cancelRequest": { en: "Cancel request", hi: "अनुरोध रद्द करें" },
  "data.cancelled": {
    en: "Your request was cancelled. You can go online again.",
    hi: "आपका अनुरोध रद्द कर दिया गया। आप फिर से ऑनलाइन हो सकते हैं।",
  },
  "data.requestedShort": { en: "Deletion requested", hi: "हटाने का अनुरोध किया" },
  "data.homeOpenData": {
    en: "Open Your data to cancel the request",
    hi: "अनुरोध रद्द करने के लिए आपका डेटा खोलें",
  },
  "data.deletionThrottled": {
    en: "You've asked or cancelled too many times in the last hour, so we can't take another right now. Nothing was changed — please try again later.",
    hi: "पिछले एक घंटे में आपने अनुरोध करने या रद्द करने की बहुत ज़्यादा कोशिशें कर ली हैं, इसलिए अभी एक और नहीं ले सकते। कुछ भी नहीं बदला गया — कृपया बाद में फिर कोशिश करें।",
  },
  "data.homeNotice": {
    en: "You've asked us to delete your account, so you're offline and won't get orders. To ride again, cancel the request in Account → Your data.",
    hi: "आपने अपना खाता हटाने को कहा है, इसलिए आप ऑफ़लाइन हैं और ऑर्डर नहीं मिलेंगे। फिर से राइड करने के लिए खाता → आपका डेटा में अनुरोध रद्द करें।",
  },
} as const satisfies Record<string, StringEntry>;

export type StringKey = keyof typeof STRINGS;
