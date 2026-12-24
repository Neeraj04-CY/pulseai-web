// PulseAI settings. Open this file in Notepad, put your value between the quotes, save, then commit and push.
// Everything here is visible to visitors. NEVER paste a secret key or a password. Help: SETUP_BACKEND.md
window.PULSE_CONFIG = {
  supabaseUrl: "",                          // Supabase, Settings, Data API: the Project URL, like https://abcd1234.supabase.co
  supabaseKey: "",                          // Supabase, Settings, API Keys: the PUBLISHABLE key, starts with sb_publishable_
  web3formsKey: "",                         // optional: a free key from web3forms.com. Empty = forms go through formsubmit.co
  formsubmitTo: "neeraj@pulseai.page",      // forms are sent to this address
  emailSignup: false,                       // true only after you add your own mail sender in Supabase. false = Google sign-in only
  calLink: "",                              // your booking page, like https://cal.com/your-name/demo
  payLinkManaged: ""                        // your payment page for the managed plan
};
