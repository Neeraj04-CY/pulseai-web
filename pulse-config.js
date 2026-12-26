// PulseAI settings. Open this file in Notepad, put your value between the quotes, save, then commit and push.
// Everything here is visible to visitors. NEVER paste a secret key or a password. Help: SETUP_BACKEND.md
window.PULSE_CONFIG = {
  supabaseUrl: "https://sjwgrkkfrpqqzhdfwdur.supabase.co",   // Supabase, Settings, Data API: the Project URL, like https://abcd1234.supabase.co
  supabaseKey: "sb_publishable_7Mb95otQ6nTZcRMAIusSYw_9vtwq3xI",   // Supabase, Settings, API Keys: the PUBLISHABLE key, starts with sb_publishable_
  web3formsKey: "",                         // optional: a free key from web3forms.com. Empty = forms go through formsubmit.co
  formsubmitTo: "neeraj@pulseai.page",      // forms are sent to this address
  emailSignup: true,                        // people can sign up with email and a password. false = Google sign-in only
  calLink: "",                              // your booking page, like https://cal.com/your-name/demo
  payLinkManaged: ""                        // your payment page for the managed plan
};
