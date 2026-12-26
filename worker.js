export default {
  async fetch(request, env) {
    const corsHeaders = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type"
    };

    if (request.method === "OPTIONS") {
      return new Response(null, { headers: corsHeaders });
    }
    if (request.method !== "POST") {
      return new Response(JSON.stringify({ ok: false, error: "Method not allowed" }), {
        status: 405,
        headers: { ...corsHeaders, "Content-Type": "application/json" }
      });
    }

    try {
      const body = await request.json();
      const action = String(body.action || "send").toLowerCase();
      const email = String(body.email || "").trim().toLowerCase();

      if (!email || !email.includes("@")) {
        return new Response(JSON.stringify({ ok: false, error: "Valid email required" }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" }
        });
      }

      if (action === "send") {
        const rateKey = `rate:${email}`;
        if (env.OTP_KV && await env.OTP_KV.get(rateKey)) {
          return new Response(JSON.stringify({ ok: false, error: "Please wait 60 seconds before resending OTP" }), {
            status: 429,
            headers: { ...corsHeaders, "Content-Type": "application/json" }
          });
        }

        const otp = String(Math.floor(100000 + Math.random() * 900000));

        if (env.OTP_KV) {
          await env.OTP_KV.put(`otp:${email}`, otp, { expirationTtl: 300 });
          await env.OTP_KV.put(rateKey, "1", { expirationTtl: 60 });
        }

        const res = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            "Authorization": `Bearer ${env.RESEND_API_KEY}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            from: env.SENDER_EMAIL || "CoinGrow365 <onboarding@resend.dev>",
            to: [email],
            subject: `${otp} is your CoinGrow365 Verification Code`,
            html: `
              <div style="font-family:Arial,sans-serif;background:#040812;color:#f8fafc;padding:24px;border-radius:14px;max-width:420px;margin:auto;border:1px solid #f59e0b;">
                <h2 style="color:#f59e0b;margin:0 0 8px;">CoinGrow365 Security</h2>
                <p style="font-size:14px;color:#cbd5e1;">Use this 6-digit OTP to verify your account. It expires in <strong>5 minutes</strong>:</p>
                <div style="font-size:28px;font-weight:900;letter-spacing:6px;color:#22d3ee;background:#0b1426;padding:12px;text-align:center;border-radius:10px;margin:14px 0;">${otp}</div>
                <p style="font-size:11px;color:#94a3b8;">If you did not request this code, ignore this email.</p>
              </div>
            `
          })
        });

        const data = await res.json();
        if (!res.ok) {
          return new Response(JSON.stringify({ ok: false, error: data.message || "Resend error" }), {
            status: 500,
            headers: { ...corsHeaders, "Content-Type": "application/json" }
          });
        }

        return new Response(JSON.stringify({ ok: true, message: "OTP sent to email" }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" }
        });
      }

      if (action === "verify") {
        const code = String(body.otp || "").trim();
        if (!env.OTP_KV) {
          return new Response(JSON.stringify({ ok: false, error: "OTP_KV binding missing" }), {
            status: 500,
            headers: { ...corsHeaders, "Content-Type": "application/json" }
          });
        }
        const savedOtp = await env.OTP_KV.get(`otp:${email}`);
        if (!savedOtp || savedOtp !== code) {
          return new Response(JSON.stringify({ ok: false, error: "Invalid or expired OTP" }), {
            status: 400,
            headers: { ...corsHeaders, "Content-Type": "application/json" }
          });
        }
        await env.OTP_KV.delete(`otp:${email}`);
        return new Response(JSON.stringify({ ok: true, message: "Email verified" }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" }
        });
      }

      return new Response(JSON.stringify({ ok: false, error: "Invalid action" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" }
      });
    } catch (err) {
      return new Response(JSON.stringify({ ok: false, error: err.message || "Server error" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" }
      });
    }
  }
};
