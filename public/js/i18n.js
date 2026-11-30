window.NabhaI18n = {
  currentLang: localStorage.getItem('nabha_lang') || 'en',
  strings: {
    en: {
      navOverview: 'Overview',
      navCourses: 'Curriculum',
      navActivities: 'Activity Lab',
      navAssessments: 'Assessments',
      navProgress: 'Progress',
      navEducator: 'Educator Studio',
      heroEyebrow: 'Patiala District · Nabha Rural Education Initiative',
      heroTitle: 'Empowering Every Rural Scholar in Nabha.',
      heroLead: 'Bilingual digital lessons, hands-on STEM & coding labs, timed assessments, and offline-ready learning bundles engineered for village classrooms.',
      exploreCourses: 'Explore Curriculum',
      openActivities: 'Try Activity Lab',
      signIn: 'Sign In',
      signOut: 'Sign Out',
      nabhaSchools: 'Nabha Partner Schools',
      scholarLeaderboard: 'Nabha Scholar Leaderboard'
    },
    pa: {
      navOverview: 'ਮੁੱਖ ਪੰਨਾ',
      navCourses: 'ਪਾਠਕ੍ਰਮ',
      navActivities: 'ਅਭਿਆਸ ਲੈਬ',
      navAssessments: 'ਪ੍ਰੀਖਿਆਵਾਂ',
      navProgress: 'ਤਰੱਕੀ',
      navEducator: 'ਅਧਿਆਪਕ ਸਟੂਡੀਓ',
      heroEyebrow: 'ਜ਼ਿਲ੍ਹਾ ਪਟਿਆਲਾ · ਨਾਭਾ ਪੇਂਡੂ ਸਿੱਖਿਆ ਪਹਿਲ',
      heroTitle: 'ਨਾਭਾ ਦੇ ਹਰ ਪੇਂਡੂ ਵਿਦਿਆਰਥੀ ਲਈ ਡਿਜੀਟਲ ਵਿੱਦਿਆ।',
      heroLead: 'ਪੰਜਾਬੀ ਅਤੇ ਅੰਗਰੇਜ਼ੀ ਵਿੱਚ ਪਾਠ, ਇੰਟਰਐਕਟਿਵ ਗਤੀਵਿਧੀਆਂ, ਪ੍ਰੀਖਿਆਵਾਂ ਅਤੇ ਪਿੰਡਾਂ ਲਈ ਆਫ਼ਲਾਈਨ ਸਟੱਡੀ ਬੰਡਲ।',
      exploreCourses: 'ਪਾਠਕ੍ਰਮ ਦੇਖੋ',
      openActivities: 'ਅਭਿਆਸ ਲੈਬ ਖੋਲ੍ਹੋ',
      signIn: 'ਲੌਗਇਨ ਕਰੋ',
      signOut: 'ਲੌਗਆਉਟ',
      nabhaSchools: 'ਨਾਭਾ ਦੇ ਸਹਿਯੋਗੀ ਸਕੂਲ',
      scholarLeaderboard: 'ਨਾਭਾ ਵਿਦਿਆਰਥੀ ਲੀਡਰਬੋਰਡ'
    },
    hi: {
      navOverview: 'मुख्य पृष्ठ',
      navCourses: 'पाठ्यक्रम',
      navActivities: 'अभ्यास लैब',
      navAssessments: 'परीक्षाएं',
      navProgress: 'प्रगति',
      navEducator: 'शिक्षक स्टूडियो',
      heroEyebrow: 'जिला पटियाला · नाभा ग्रामीण शिक्षा पहल',
      heroTitle: 'नाभा के प्रत्येक ग्रामीण विद्यार्थी का डिजिटल सशक्तिकरण।',
      heroLead: 'द्विभाषी पाठ, व्यावहारिक गतिविधियां, स्वचालित मूल्यांकन और कम नेटवर्क वाले गांवों के लिए ऑफ़लाइन अध्ययन सामग्री।',
      exploreCourses: 'पाठ्यक्रम देखें',
      openActivities: 'अभ्यास लैब खोलें',
      signIn: 'साइन इन',
      signOut: 'साइन आउट',
      nabhaSchools: 'नाभा के सहभागी विद्यालय',
      scholarLeaderboard: 'नाभा छात्र लीडरबोर्ड'
    }
  },
  t(key) {
    const i18n = window.NabhaI18n;
    const pack = i18n.strings[i18n.currentLang] || i18n.strings.en;
    return pack[key] || i18n.strings.en[key] || key;
  },
  setLang(lang) {
    const i18n = window.NabhaI18n;
    if (i18n.strings[lang]) {
      i18n.currentLang = lang;
      localStorage.setItem('nabha_lang', lang);
    }
  }
};
