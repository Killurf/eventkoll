import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function slugify(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9åäö]+/g, "-").replace(/(^-|-$)/g, "");
}

function guessCategory(title: string, desc: string): string {
  const t = (title + " " + desc).toLowerCase();
  if (t.match(/konsert|musik|live|festival|dj/)) return "Musik";
  if (t.match(/teater|föreställning|show|stand-up/)) return "Teater";
  if (t.match(/konst|utställning|vernissage|galleri/)) return "Konst";
  if (t.match(/barn|familj|kids/)) return "Familj";
  if (t.match(/sport|match|lopp|tävling|cup/)) return "Sport";
  if (t.match(/mat|food|marknad|krog/)) return "Mat & Dryck";
  return "Övrigt";
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    const events: any[] = [];

    // Scrape Visit Värmland
    try {
      const res = await fetch("https://www.visitvarmland.com/evenemang");
      const html = await res.text();
      const eventBlocks = html.split('<div class="event-card').slice(1);
      for (const block of eventBlocks.slice(0, 20)) {
        const titleMatch = block.match(/class="event-card__title[^"]*"[^>]*>([^<]+)/);
        const dateMatch = block.match(/class="event-card__date[^"]*"[^>]*>([^<]+)/);
        const locationMatch = block.match(/class="event-card__location[^"]*"[^>]*>([^<]+)/);
        if (titleMatch) {
          const title = titleMatch[1].trim();
          events.push({
            id: slugify(title),
            title,
            date: dateMatch?.[1]?.trim() || "Se hemsida",
            location: locationMatch?.[1]?.trim() || "Värmland",
            category: guessCategory(title, ""),
            description: `Evenemang från Visit Värmland`,
            source: "visitvarmland.com",
          });
        }
      }
    } catch (e) {
      console.error("Visit Värmland scrape error:", e);
    }

    // Scrape karlskoga.se
    try {
      const res = await fetch("https://www.karlskoga.se/evenemang");
      const html = await res.text();
      const eventBlocks = html.split('<article').slice(1);
      for (const block of eventBlocks.slice(0, 20)) {
        const titleMatch = block.match(/<h[23][^>]*>([^<]+)/);
        const dateMatch = block.match(/datetime="([^"]+)"/);
        if (titleMatch) {
          const title = titleMatch[1].trim();
          events.push({
            id: slugify(title + "-karlskoga"),
            title,
            date: dateMatch?.[1]?.trim() || "Se hemsida",
            location: "Karlskoga",
            category: guessCategory(title, ""),
            description: `Evenemang från karlskoga.se`,
            source: "karlskoga.se",
          });
        }
      }
    } catch (e) {
      console.error("Karlskoga scrape error:", e);
    }

    // Upsert to database
    if (events.length > 0) {
      const { error } = await supabase
        .from("events")
        .upsert(events, { onConflict: "id" });
      if (error) throw error;
    }

    return new Response(
      JSON.stringify({ success: true, count: events.length }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error) {
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
