# Rangjodi: setup guide

Customers sign up, upload an outfit photo, the AI suggests matching chudi sets, they order, and track the status in their dashboard. You update the status in the Admin page.

Stack: Supabase (login, database, photo storage) + Vercel (website and the AI function) + Claude API (reads the photo). All three have a free tier to start. The Claude API is paid per photo.

## 1. Supabase (10 minutes)
1. Create a project at supabase.com.
2. SQL Editor > New query > paste all of `supabase/schema.sql` > Run.
3. Authentication > Providers > Email. For quick testing turn "Confirm email" off. For real customers keep it on and set your site URL under Authentication > URL Configuration.
4. Project Settings > API: copy the **Project URL**, the **anon key** and the **service_role key**.

## 2. Make yourself admin
1. Open your site, click Sign in > Create account, and register with your own email.
2. In Supabase SQL Editor run (use your email):
   `update public.profiles set role = 'admin' where id = (select id from auth.users where email = 'you@example.com');`
3. Sign out and in again. An "Admin" link appears in the menu.

## 3. Claude API key
Create a key at console.anthropic.com and add credit. Each photo costs one small API call; see Anthropic pricing. Each customer is limited to 10 photos per hour (change `LIMIT_PER_HOUR` in `api/analyze.js`).

## 4. Configure the site
Edit `public/config.js`: paste the Project URL and anon key, and your WhatsApp number. Never put the service_role key in this file.

## 5. Deploy on Vercel
1. Put this folder in a GitHub repo, then import it at vercel.com (Framework: Other). `vercel.json` already sets the `public` folder.
2. Project Settings > Environment Variables, add:
   - `SUPABASE_URL` (Project URL)
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `ANTHROPIC_API_KEY`
   - optional `ANTHROPIC_MODEL` (default `claude-sonnet-5-5`)
3. Deploy. Opening the page from a normal browser tab matters: the AI call goes to `/api/analyze` on the same site.

## What is secured
- Customers see only their own orders, events and photos. Only admins see everyone's and can change status.
- Price and starting status are set by the database, not the browser. Customers cannot change them or edit an order afterwards.
- The AI function needs a valid login, checks the image, and is rate-limited. API keys stay on the server.

## Not included
- Online payment. Orders are confirmed on WhatsApp and paid by UPI manually. Razorpay can be added later.
- Email or WhatsApp notifications on status change. Customers see updates in My orders.
- The AI reads colour from a photo. Lighting can still shift results, so check the customer photo in Admin before you pack.
