// Language support. English is the source text. A language pack maps the exact English text to its translation,
// so pages need no changes: h() in core.js translates text, placeholders and labels on the way in.
// To add a language (e.g. Tamil): add a pack below, keyed 'ta'. A language is offered to users only once its pack exists.

export const LANG_NAMES = { en: 'English', hi: 'हिन्दी', ta: 'தமிழ்', te: 'తెలుగు', kn: 'ಕನ್ನಡ', ml: 'മലയാളം', mr: 'मराठी', gu: 'ગુજરાતી', bn: 'বাংলা', pa: 'ਪੰਜਾਬੀ', or: 'ଓଡ଼ିଆ', as: 'অসমীয়া', kok: 'कोंकणी' };

// Main local language of each state / union territory. Hindi is the fallback for Hindi-belt states.
export const STATE_LANG = {
  'Andhra Pradesh': 'te', 'Arunachal Pradesh': 'hi', 'Assam': 'as', 'Bihar': 'hi', 'Chhattisgarh': 'hi', 'Goa': 'kok', 'Gujarat': 'gu', 'Haryana': 'hi',
  'Himachal Pradesh': 'hi', 'Jharkhand': 'hi', 'Karnataka': 'kn', 'Kerala': 'ml', 'Madhya Pradesh': 'hi', 'Maharashtra': 'mr', 'Manipur': 'hi',
  'Meghalaya': 'en', 'Mizoram': 'en', 'Nagaland': 'en', 'Odisha': 'or', 'Punjab': 'pa', 'Rajasthan': 'hi', 'Sikkim': 'hi', 'Tamil Nadu': 'ta',
  'Telangana': 'te', 'Tripura': 'bn', 'Uttar Pradesh': 'hi', 'Uttarakhand': 'hi', 'West Bengal': 'bn',
  'Andaman and Nicobar Islands': 'hi', 'Chandigarh': 'hi', 'Dadra and Nagar Haveli and Daman and Diu': 'gu', 'Delhi': 'hi', 'Jammu and Kashmir': 'hi',
  'Ladakh': 'hi', 'Lakshadweep': 'ml', 'Puducherry': 'ta',
};
export const STATES = Object.keys(STATE_LANG).sort();

const hi = {
  'Pick a free hour, pay, play. Short of players? We help you fill your team.': 'खाली घंटा चुनें, पेमेंट करें, खेलें। खिलाड़ी कम हैं? हम आपकी टीम पूरी करने में मदद करते हैं।',
  // navigation
  'Venues': 'वेन्यू', 'Players': 'खिलाड़ी', 'Tournaments': 'टूर्नामेंट', 'Games': 'मेरे गेम', 'Play & Save': 'खेलो और बचाओ', 'Leaderboard': 'लीडरबोर्ड', 'Rewards': 'रिवॉर्ड्स',
  'Messages': 'संदेश', 'My venues': 'मेरे वेन्यू', 'List venue': 'वेन्यू जोड़ें', 'Admin': 'एडमिन', 'Log in': 'लॉग इन', 'Log out': 'लॉग आउट', 'Sign up': 'साइन अप', 'Menu': 'मेन्यू',
  'Notifications': 'सूचनाएं', 'No notifications yet.': 'अभी कोई सूचना नहीं है।', 'Logged out': 'लॉग आउट हो गए', 'Page not found': 'पेज नहीं मिला', 'That page does not exist.': 'यह पेज मौजूद नहीं है।',
  'Language': 'भाषा', 'State': 'राज्य', 'Choose your state': 'अपना राज्य चुनें',
  // login / signup
  'Welcome back': 'वापसी पर स्वागत है', 'Log in to book, split the bill and find players.': 'बुकिंग करने, बिल बांटने और खिलाड़ी ढूंढने के लिए लॉग इन करें।',
  'Email or mobile number': 'ईमेल या मोबाइल नंबर', 'Password': 'पासवर्ड', 'Forgot password?': 'पासवर्ड भूल गए?', 'New here? ': 'नए हैं? ', 'Create an account': 'खाता बनाएं',
  'Logging in…': 'लॉग इन हो रहा है…', 'Please log in first': 'पहले लॉग इन करें', 'Please log in to book': 'बुक करने के लिए लॉग इन करें',
  'Create your FieldIn account': 'अपना FieldIn खाता बनाएं', 'Free to join. Your phone number and area help us show you nearby games and players you can trust.': 'जुड़ना मुफ़्त है। आपका फ़ोन नंबर और एरिया हमें पास के गेम और भरोसेमंद खिलाड़ी दिखाने में मदद करते हैं।',
  'Full name': 'पूरा नाम', 'Email': 'ईमेल', 'Mobile number (India)': 'मोबाइल नंबर (भारत)', '8 or more characters, with a letter and a number': 'कम से कम 8 अक्षर, जिसमें एक अक्षर और एक अंक हो',
  'City': 'शहर', 'Area / locality': 'एरिया / मोहल्ला', 'e.g. Vaishali Nagar, Mansarovar, Malviya Nagar': 'जैसे वैशाली नगर, मानसरोवर, मालवीय नगर', 'Sports you play': 'आप कौन से खेल खेलते हैं',
  'Referral code (optional)': 'रेफ़रल कोड (ज़रूरी नहीं)', 'You both get bonus coins': 'दोनों को बोनस कॉइन मिलेंगे', 'Create account': 'खाता बनाएं', 'Creating your account…': 'आपका खाता बन रहा है…',
  'Welcome to FieldIn!': 'FieldIn में आपका स्वागत है!', 'Already registered? ': 'पहले से खाता है? ', 'Forgot your password?': 'पासवर्ड भूल गए?', 'Send reset link': 'रीसेट लिंक भेजें',
  'Check your email': 'अपना ईमेल देखें', 'Back to log in': 'लॉग इन पर वापस', 'Choose a new password': 'नया पासवर्ड चुनें', 'New password': 'नया पासवर्ड', 'Save new password': 'नया पासवर्ड सेव करें', 'Password changed. Please log in.': 'पासवर्ड बदल गया। कृपया लॉग इन करें।',
  // home
  'Book a ': 'बुक करें ', 'turf or court': 'टर्फ़ या कोर्ट', ' in Jaipur': ' जयपुर में', 'Pick a sport, pick a free hour, pay. Split the cost with friends, or find players to complete your team.': 'खेल चुनें, खाली घंटा चुनें, पेमेंट करें। दोस्तों के साथ खर्च बांटें, या अपनी टीम पूरी करने के लिए खिलाड़ी ढूंढें।',
  'Free to join': 'जुड़ना मुफ़्त', 'No hidden fees': 'कोई छुपी फ़ीस नहीं', 'Slot held for you while you pay': 'पेमेंट करते समय स्लॉट आपके लिए रुका रहता है', 'Book a venue': 'वेन्यू बुक करें', 'Find players': 'खिलाड़ी ढूंढें',
  'Crack the Grid: solve Sudoku, save up to 5%': 'क्रैक द ग्रिड: सुडोकू हल करें, 5% तक बचाएं', 'Every level you clear takes 1% off every booking. Start today and your next game costs less.': 'हर लेवल पार करने पर हर बुकिंग पर 1% छूट मिलती है। आज ही शुरू करें, अगला गेम सस्ता पड़ेगा।', 'Play level 1': 'लेवल 1 खेलें',
  'Venues near you': 'आपके पास के वेन्यू', 'Live occupancy for today, updated as people book.': 'आज की लाइव बुकिंग स्थिति, लोगों के बुक करते ही अपडेट होती है।', 'See all': 'सब देखें', 'Pick your sport': 'अपना खेल चुनें', 'Tap a sport to see venues with free hours.': 'खाली घंटों वाले वेन्यू देखने के लिए खेल पर टैप करें।', 'See venues': 'वेन्यू देखें',
  'How FieldIn works': 'FieldIn कैसे काम करता है', 'Pick a venue': 'वेन्यू चुनें', 'Filter by sport and area, see live availability, choose your hour.': 'खेल और एरिया से छांटें, लाइव उपलब्धता देखें, अपना घंटा चुनें।', 'Hold and pay': 'रोकें और पेमेंट करें', 'Your slot is held while you pay. Nobody else can take it.': 'पेमेंट के दौरान आपका स्लॉट रुका रहता है। कोई और उसे नहीं ले सकता।',
  'Split with friends': 'दोस्तों के साथ बांटें', 'Send each friend their own payment link. The booking confirms when all have paid.': 'हर दोस्त को उसका अपना पेमेंट लिंक भेजें। सबके पेमेंट करते ही बुकिंग पक्की हो जाती है।', 'Play and level up': 'खेलें और आगे बढ़ें', 'Build your athlete resume, climb the leaderboard, and solve Sudoku for cheaper games.': 'अपना एथलीट रिज़्यूमे बनाएं, लीडरबोर्ड पर चढ़ें, और सस्ते गेम के लिए सुडोकू हल करें।',
  'Short of players? Or want a game?': 'खिलाड़ी कम हैं? या खेलना चाहते हैं?', 'FieldIn works for both sides.': 'FieldIn दोनों के लिए काम करता है।', 'Captains': 'कैप्टन', 'Solo players': 'अकेले खिलाड़ी', 'Join a squad': 'किसी टीम से जुड़ें',
  'Split the bill, to the paisa': 'बिल बांटें, पैसे-पैसे का हिसाब', 'Three ways to pay less': 'कम पैसे देने के तीन तरीके', 'Applied automatically. You never need a code.': 'अपने आप लग जाती है। कोई कोड नहीं चाहिए।', 'Weekday mornings and afternoons cost less.': 'हफ़्ते के दिनों में सुबह और दोपहर सस्ती होती है।',
  'Features': 'ख़ास बातें', 'No double bookings': 'डबल बुकिंग नहीं', 'Off-peak savings': 'ऑफ-पीक बचत', 'Players who show up': 'जो खिलाड़ी समय पर आते हैं', 'Athlete resume': 'एथलीट रिज़्यूमे', 'Works like an app': 'ऐप की तरह चलता है',
  'Own a turf or court?': 'क्या आपका टर्फ़ या कोर्ट है?', 'List it for free, manage bookings from your dashboard, and fill quiet hours.': 'मुफ़्त में जोड़ें, डैशबोर्ड से बुकिंग संभालें, और खाली घंटे भरें।', 'List your venue': 'अपना वेन्यू जोड़ें', 'Common questions': 'अक्सर पूछे जाने वाले सवाल',
  'Do I need an account?': 'क्या खाता बनाना ज़रूरी है?', 'How does splitting the bill work?': 'बिल बांटना कैसे काम करता है?', 'Can two people book the same slot?': 'क्या दो लोग एक ही स्लॉट बुक कर सकते हैं?', 'What discounts are there?': 'कौन-कौन सी छूट हैं?', 'Can I cancel and get a refund?': 'क्या मैं कैंसल करके रिफ़ंड ले सकता/सकती हूं?', 'Cancellation and Refunds': 'कैंसलेशन और रिफ़ंड',
  // venues & booking
  'Area or venue name': 'एरिया या वेन्यू का नाम', 'Sport': 'खेल', 'Where': 'कहां', 'Date': 'तारीख़', 'Search venues': 'वेन्यू खोजें', 'Search area or name': 'एरिया या नाम खोजें', 'Search': 'खोजें', 'Any price': 'कोई भी कीमत', 'Price': 'कीमत', 'No venues match': 'कोई वेन्यू नहीं मिला',
  'Try a different sport, date or area. Know a good turf that is not here yet?': 'कोई और खेल, तारीख़ या एरिया आज़माएं। कोई अच्छा टर्फ़ जानते हैं जो यहां नहीं है?', 'View slots & book': 'स्लॉट देखें और बुक करें', 'Share on WhatsApp': 'WhatsApp पर शेयर करें', 'Tell a venue owner on WhatsApp': 'वेन्यू मालिक को WhatsApp पर बताएं',
  'Booked today': 'आज बुक', ' per hour': ' प्रति घंटा', '← All venues': '← सभी वेन्यू', 'Choose a slot': 'स्लॉट चुनें', 'Pick a start time to see the price.': 'कीमत देखने के लिए शुरू होने का समय चुनें।', 'Duration': 'अवधि', ' hour': ' घंटा', ' hours': ' घंटे',
  'I will pay it all': 'मैं पूरा पेमेंट करूंगा/करूंगी', 'Split with my squad': 'अपनी टीम के साथ बांटें', 'Payment': 'पेमेंट', 'People splitting': 'बांटने वाले लोग', 'Coupon': 'कूपन', 'Total': 'कुल', 'Hold slot & get payment links': 'स्लॉट रोकें और पेमेंट लिंक पाएं', 'Hold slot & continue to pay': 'स्लॉट रोकें और पेमेंट करें',
  'Played': 'खेला गया', 'Waiting for payment': 'पेमेंट का इंतज़ार', 'Cancelled': 'कैंसल', 'Expired: not paid in time': 'समय पर पेमेंट नहीं हुआ', 'Payment successful': 'पेमेंट सफल', '← My games': '← मेरे गेम', 'You are all set. See you on the field!': 'सब तैयार है। मैदान पर मिलते हैं!', 'Copy link': 'लिंक कॉपी करें', 'Who showed up?': 'कौन आया?',
  'Captain (you)': 'कैप्टन (आप)', 'Captain': 'कैप्टन', 'Player': 'खिलाड़ी',
  // players & profile
  'My profile': 'मेरी प्रोफ़ाइल', 'Edit profile': 'प्रोफ़ाइल बदलें', 'Save changes': 'बदलाव सेव करें', 'Name': 'नाम', 'Skill level': 'स्किल लेवल', 'Sports': 'खेल', 'Bio': 'परिचय', 'Download PDF resume': 'PDF रिज़्यूमे डाउनलोड करें', 'Games played': 'खेले गए गेम', 'Trust score': 'ट्रस्ट स्कोर', 'Recent matches': 'हाल के मैच',
  'Friends': 'दोस्त', 'Add friend': 'दोस्त बनाएं', 'Open squads': 'खुली टीमें', 'Post a squad': 'टीम पोस्ट करें', 'Any area': 'कोई भी एरिया', 'No open squads': 'कोई खुली टीम नहीं', 'Be the first to post one.': 'सबसे पहले आप पोस्ट करें।', 'Request to join': 'जुड़ने का अनुरोध', 'Accept': 'मंज़ूर', 'Decline': 'मना करें', 'Post squad': 'टीम पोस्ट करें',
  'My games': 'मेरे गेम', 'Your bookings, squads and invites in one place.': 'आपकी बुकिंग, टीमें और न्योते एक जगह।', 'Bookings': 'बुकिंग', 'Find a venue': 'वेन्यू ढूंढें', 'Squads': 'टीमें', 'Top players': 'टॉप खिलाड़ी', 'Full leaderboard': 'पूरा लीडरबोर्ड', 'No players yet.': 'अभी कोई खिलाड़ी नहीं।', 'Invite': 'न्योता भेजें', 'Add': 'जोड़ें',
  // Crack the Grid
  'Crack the Grid': 'क्रैक द ग्रिड', 'Solve a Sudoku, take 1% off every booking. Clear 5 levels for a 5% welcome discount.': 'सुडोकू हल करें, हर बुकिंग पर 1% छूट पाएं। 5 लेवल पार करें और 5% वेलकम छूट पाएं।', 'Log in to save your levels and your discount.': 'अपने लेवल और छूट सेव करने के लिए लॉग इन करें।',
  'Submit solution': 'हल जमा करें', 'Erase': 'मिटाएं', 'The ladder': 'सीढ़ी', 'on every booking right now': 'अभी हर बुकिंग पर',
  // store credit
  'FieldIn credit': 'FieldIn क्रेडिट', 'FieldIn credit used': 'FieldIn क्रेडिट इस्तेमाल हुआ', 'Money from cancelled bookings. It is used automatically on your next booking.': 'कैंसल की गई बुकिंग का पैसा। यह आपकी अगली बुकिंग पर अपने आप इस्तेमाल हो जाता है।',
  'Cancel booking': 'बुकिंग कैंसल करें', 'Cancel and keep as credit': 'कैंसल करें और क्रेडिट रखें', 'Cancel and refund to my bank': 'कैंसल करें और बैंक में रिफ़ंड लें', 'Booking cancelled': 'बुकिंग कैंसल हो गई', 'Booking cancelled. Your money is now FieldIn credit.': 'बुकिंग कैंसल हो गई। आपका पैसा अब FieldIn क्रेडिट है।', 'Booking cancelled. Refund started.': 'बुकिंग कैंसल हो गई। रिफ़ंड शुरू हो गया।',
  'Cancelling now returns nothing, because the game starts in less than 6 hours. Cancel anyway?': 'अभी कैंसल करने पर कुछ वापस नहीं मिलेगा, क्योंकि खेल 6 घंटे से कम में शुरू होगा। फिर भी कैंसल करें?',
  // late cancel: no refund, kept as credit at this venue only
  'The game starts in less than 6 hours, so this cannot be refunded.': 'खेल 6 घंटे से कम में शुरू होगा, इसलिए इसका रिफ़ंड नहीं हो सकता।',
  'will stay as your credit at this venue only, not at other venues, and is taken off your next booking here. Cancel?': 'आपके क्रेडिट के रूप में सिर्फ़ इसी वेन्यू पर रहेगा, दूसरे वेन्यू पर नहीं चलेगा, और यहाँ की अगली बुकिंग में कट जाएगा। कैंसल करें?',
  'Booking cancelled. Your money is now credit at this venue.': 'बुकिंग कैंसल हो गई। आपका पैसा अब इसी वेन्यू पर क्रेडिट है।',
  // half payment (advance to the venue) and venue credit
  'Half now, half at the venue': 'आधा अभी, आधा वेन्यू पर', 'Hold slot & pay the advance': 'स्लॉट रोकें और एडवांस दें', 'Pay now (to the venue’s UPI)': 'अभी दें (वेन्यू के UPI पर)', 'Pay at the venue': 'वेन्यू पर दें',
  'The advance goes straight to the venue. If you cancel or reschedule 6 or more hours before the game, it stays as credit for you at this venue and is taken off your next booking there. It is not cash and cannot be used at other venues.': 'एडवांस सीधे वेन्यू को जाता है। अगर आप खेल से 6 या ज़्यादा घंटे पहले कैंसल या रीशेड्यूल करते हैं, तो यह आपके लिए इसी वेन्यू पर क्रेडिट बनकर रहता है और वहीं अगली बुकिंग में कट जाता है। यह कैश नहीं है और दूसरे वेन्यू पर इस्तेमाल नहीं हो सकता।',
  'Your credit at this venue': 'इस वेन्यू पर आपका क्रेडिट', 'Venue credit used': 'वेन्यू क्रेडिट इस्तेमाल हुआ', 'Credit at venues': 'वेन्यू पर क्रेडिट', 'Advance you already paid to a venue and kept after cancelling or rescheduling. It is not cash: it is taken off your next booking at that same venue.': 'वह एडवांस जो आप वेन्यू को दे चुके हैं और कैंसल या रीशेड्यूल के बाद रखा गया। यह कैश नहीं है: यह उसी वेन्यू पर आपकी अगली बुकिंग में कट जाता है।',
  'Cancel and keep as venue credit': 'कैंसल करें और वेन्यू क्रेडिट रखें', 'Cancel this booking?': 'यह बुकिंग कैंसल करें?', 'stays with the venue as your credit and is taken off your next booking at this venue.': 'वेन्यू पर आपके क्रेडिट के रूप में रहेगा और इसी वेन्यू की अगली बुकिंग में कट जाएगा।', 'Booking cancelled. Your advance is now credit at this venue.': 'बुकिंग कैंसल हो गई। आपका एडवांस अब इस वेन्यू पर क्रेडिट है।',
  'Pay the advance:': 'एडवांस दें:', 'Pay at the venue:': 'वेन्यू पर दें:', ' when you arrive.': ' पहुंचने पर।', 'Advance received by the venue:': 'वेन्यू को एडवांस मिल गया:', 'Your credit at this venue covered the advance.': 'इस वेन्यू पर आपके क्रेडिट से एडवांस पूरा हो गया।',
  'Scan this QR with any UPI app (GPay, PhonePe, Paytm, BHIM), or tap the button on your phone. The money goes straight to the venue.': 'इस QR को किसी भी UPI ऐप (GPay, PhonePe, Paytm, BHIM) से स्कैन करें, या फ़ोन पर बटन दबाएं। पैसा सीधे वेन्यू को जाता है।',
  'Pay': 'दें', 'with UPI app': 'UPI ऐप से', 'UPI QR code': 'UPI QR कोड', 'UPI ID: ': 'UPI ID: ', 'Copy': 'कॉपी', 'UPI ID copied': 'UPI ID कॉपी हो गई',
  'UPI reference number (12 digits)': 'UPI रेफ़रेंस नंबर (12 अंक)', 'UPI reference number': 'UPI रेफ़रेंस नंबर', 'After paying, type the reference number from your payment app so the venue can find it:': 'पेमेंट के बाद अपने पेमेंट ऐप का रेफ़रेंस नंबर डालें ताकि वेन्यू उसे ढूंढ सके:', 'I have paid': 'मैंने पेमेंट कर दिया',
  'Thanks. The venue will confirm shortly.': 'धन्यवाद। वेन्यू जल्दी ही कन्फ़र्म करेगा।', 'You told us you paid. The venue will check and confirm your slot. You can also message them on WhatsApp.': 'आपने बताया कि पेमेंट हो गया। वेन्यू जांचकर आपका स्लॉट कन्फ़र्म करेगा। आप WhatsApp पर भी उन्हें मैसेज कर सकते हैं।', 'Reference:': 'रेफ़रेंस:', 'Message the venue on WhatsApp': 'वेन्यू को WhatsApp पर मैसेज करें',
  'Half payment (advance by UPI)': 'हाफ़ पेमेंट (UPI से एडवांस)', 'Add your UPI ID so players can pay half now and half at your venue. The advance comes straight to you; FieldIn never holds it. You confirm each advance once you see it in your UPI app. Leave empty to switch it off.': 'अपनी UPI ID डालें ताकि खिलाड़ी आधा अभी और आधा आपके वेन्यू पर दे सकें। एडवांस सीधे आपके पास आता है; FieldIn उसे नहीं रखता। UPI ऐप में पैसा दिखने पर आप हर एडवांस कन्फ़र्म करें। बंद करने के लिए खाली छोड़ें।',
  'UPI ID': 'UPI ID', 'Save': 'सेव करें', 'Half payment is on': 'हाफ़ पेमेंट चालू है', 'Half payment is off': 'हाफ़ पेमेंट बंद है',
  'Advance': 'एडवांस', ' · collect ': ' · वेन्यू पर लें ', ' at venue': ' ', 'Player says they paid. Reference:': 'खिलाड़ी कहता है पेमेंट हो गया। रेफ़रेंस:', 'Waiting for the player to pay': 'खिलाड़ी के पेमेंट का इंतज़ार',
  'Money received': 'पैसा मिल गया', 'Not received': 'नहीं मिला', 'Booking confirmed': 'बुकिंग कन्फ़र्म हो गई', 'Slot released': 'स्लॉट छोड़ दिया गया', 'Confirm only if this amount has reached your UPI account:': 'तभी कन्फ़र्म करें जब यह रकम आपके UPI अकाउंट में आ गई हो:', 'Confirm this booking?': 'यह बुकिंग कन्फ़र्म करें?', 'Release this slot because the money has not arrived?': 'पैसा नहीं आया, क्या यह स्लॉट छोड़ दें?',
  'Advance received': 'एडवांस मिल गया',
  // owners & misc
  'No venues yet': 'अभी कोई वेन्यू नहीं', 'Venue owners can list their ground in two minutes.': 'वेन्यू मालिक दो मिनट में अपना ग्राउंड जोड़ सकते हैं।', 'Do you know a turf or court in Jaipur?': 'क्या आप जयपुर में कोई टर्फ़ या कोर्ट जानते हैं?', 'List a venue': 'वेन्यू जोड़ें',
  'Tell the owner to list it on FieldIn for free. More venues means more choice for everyone.': 'मालिक से कहें कि इसे FieldIn पर मुफ़्त में जोड़े। ज़्यादा वेन्यू यानी सबके लिए ज़्यादा विकल्प।',
  'Waiting for admin approval. Only you can see this page.': 'एडमिन की मंज़ूरी का इंतज़ार है। यह पेज सिर्फ़ आप देख सकते हैं।', 'Booking opens once the venue is approved.': 'वेन्यू मंज़ूर होते ही बुकिंग शुरू होगी।',
  '4 of 5 players joined': '5 में से 4 खिलाड़ी जुड़े',
  '⚡ 25% off this hour': '⚡ इस घंटे 25% छूट',
  'Any sport': 'कोई भी खेल',
  'FieldIn · One Game. Unlimited Connections.': 'FieldIn · एक खेल। अनगिनत दोस्त।',
  'Venues live': 'चालू वेन्यू',
  'Sports supported': 'उपलब्ध खेल',
  'Slot held while you pay': 'पेमेंट के दौरान स्लॉट रुका रहता है',
  'Hidden fees': 'छुपी फ़ीस',
  'Off-peak: 20% off': 'ऑफ़-पीक: 20% छूट',
  'Flash slots: 25% off': 'फ़्लैश स्लॉट: 25% छूट',
  'Crack the Grid: up to 5%': 'क्रैक द ग्रिड: 5% तक',
  'An open hour starting within 3 hours drops in price. Look for the \u26A1.': '3 घंटे के अंदर शुरू होने वाला खाली घंटा सस्ता हो जाता है। ⚡ देखें।',
  'Each Sudoku level you clear takes 1% off every booking.': 'हर सुडोकू लेवल पार करने पर हर बुकिंग पर 1% छूट मिलती है।',
  'Once an hour is booked, nobody else can take it, even when many people book at once.': 'एक बार घंटा बुक हो जाए तो उसे कोई और नहीं ले सकता, चाहे कई लोग एक साथ बुक करें।',
  'Weekday mornings and afternoons are 20% cheaper, automatically.': 'हफ़्ते के दिनों में सुबह और दोपहर अपने आप 20% सस्ती होती है।',
  'Trust scores and captain no-show flags keep squads reliable.': 'ट्रस्ट स्कोर और कैप्टन की नो-शो फ़्लैग से टीमें भरोसेमंद रहती हैं।',
  'Match history and hours by sport, as a one-click PDF.': 'मैच हिस्ट्री और खेल के अनुसार घंटे, एक क्लिक में PDF के रूप में।',
  'Booking details, invites and payment links in one tap.': 'बुकिंग की जानकारी, न्योते और पेमेंट लिंक एक टैप में।',
  'Install FieldIn on your phone. Venues open even when you are offline.': 'FieldIn को अपने फ़ोन पर इंस्टॉल करें। ऑफ़लाइन होने पर भी वेन्यू खुलते हैं।',
  'Post the positions you need. See every applicant\'s resume and trust score before you say yes.': 'जिन पोज़िशन पर खिलाड़ी चाहिए, वो पोस्ट करें। हाँ कहने से पहले हर आवेदक का रिज़्यूमे और ट्रस्ट स्कोर देखें।',
  'Mark yourself available with your sport and budget. Captains can invite you, and you can ask to join open squads.': 'अपना खेल और बजट बताकर खुद को उपलब्ध करें। कैप्टन आपको बुला सकते हैं और आप खुली टीमों में जुड़ने को कह सकते हैं।',
  'The total is divided between players with nothing lost to rounding. Each friend pays their own share through their own link, so the captain never chases money.': 'कुल रकम खिलाड़ियों में बँट जाती है, एक पैसा भी राउंडिंग में नहीं खोता। हर दोस्त अपने लिंक से अपना हिस्सा देता है, इसलिए कैप्टन को पैसे नहीं माँगने पड़ते।',
  'Badminton': 'बैडमिंटन',
  'Basketball': 'बास्केटबॉल',
  'Cricket': 'क्रिकेट',
  'Football': 'फ़ुटबॉल',
  'Table Tennis': 'टेबल टेनिस',
  'Tennis': 'टेनिस',
  'Volleyball': 'वॉलीबॉल',
  'Change the time': 'समय बदलें',
  'Move my booking': 'मेरी बुकिंग शिफ्ट करें',
  'Moved to your new time.': 'नए समय पर शिफ्ट हो गई।',
  'Move this booking to the new time? Your advance stays with this venue as credit and is used for the new booking.': 'बुकिंग को नए समय पर ले जाएँ? आपका एडवांस इसी वेन्यू पर क्रेडिट रहेगा और नई बुकिंग में लगेगा।',
  'That time was just taken. Please pick another.': 'वह समय अभी किसी ने ले लिया। कृपया दूसरा चुनें।',
  'Your old booking is cancelled and the advance is safe as credit at this venue. Please book the new time from the venue page.': 'आपकी पुरानी बुकिंग रद्द हो गई है और एडवांस इस वेन्यू पर क्रेडिट के रूप में सुरक्षित है। कृपया वेन्यू पेज से नया समय बुक करें।',
  'Pickleball': 'पिकलबॉल',
  'Padel': 'पैडल',
};

export const PACKS = { hi };
// Other languages are loaded from the server and appear ONLY after a native speaker has reviewed them (admin > Languages).
const REVIEWED = [];
try {
  const r = await fetch('/api/i18n/languages', { signal: AbortSignal.timeout(2500) });
  if (r.ok) for (const l of (await r.json()).languages || []) if (LANG_NAMES[l.code] && l.code !== 'en' && l.code !== 'hi') REVIEWED.push(l.code);
} catch { /* offline or server busy: English and Hindi still work */ }
export const available = () => ['en', 'hi', ...REVIEWED];

let lang = 'en';
try { const s = localStorage.getItem('fieldin_lang'); if (s && available().includes(s)) lang = s; } catch { /* storage blocked */ }
if (lang !== 'en' && !PACKS[lang]) {
  try {
    const r = await fetch('/api/i18n/' + lang, { signal: AbortSignal.timeout(4000) });
    if (!r.ok) throw new Error('not available');
    PACKS[lang] = await r.json();
  } catch { lang = 'en'; /* pack missing or hidden again: fall back to English */ }
}
document.documentElement.lang = lang === 'en' ? 'en-IN' : lang;

export const getLang = () => lang;
export function setLang(code, byUser = true) {
  if (!available().includes(code)) return;
  try { localStorage.setItem('fieldin_lang', code); if (byUser) localStorage.setItem('fieldin_lang_set', '1'); } catch { /* storage blocked */ }
  location.reload();
}
export const langChosenByUser = () => { try { return !!localStorage.getItem('fieldin_lang_set'); } catch { return false; } };

// Languages worth offering for a state: its local language if we have it, Hindi, and English.
export function languagesForState(st) {
  const local = STATE_LANG[st] || 'en';
  return [...new Set([local, 'hi', 'en'])].filter((c) => available().includes(c));
}
export const suggestedLang = (st) => languagesForState(st)[0] || 'en';

export function tr(s) {
  if (lang === 'en' || typeof s !== 'string') return s;
  const pack = PACKS[lang]; if (!pack) return s;
  if (pack[s] !== undefined) return pack[s];
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(s); const hit = m && pack[m[2]];
  return hit ? m[1] + hit + m[3] : s;
}
