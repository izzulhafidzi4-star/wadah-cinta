(() => {
  "use strict";

  const SUPABASE_URL = "https://bjfqwgfqppwdzmdrjahu.supabase.co";
  const SUPABASE_PUBLISHABLE_KEY =
    "sb_publishable_Ik3KnaEo5CDw83RbRqxSOg_G9HPgBkz";

  window.WADAH_CINTA_SUPABASE = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY
  );
})();
