
# GoldenHour

Hinglish voice AI co-pilot for ambulance paramedics, built with Gemini.
Build with Google Gemini hackathon · PS 03 Customer & Frontline Voice Agents · Team SoloNex (Amit Kumar Choudhary)

Live app (public, no login): https://goldenhour-1-433327785285.us-west1.run.app

## What it does
The paramedic just talks. The ER is ready before the ambulance arrives.

• Voice-to-Triage Record: age, incident, vitals timeline, injuries, GCS, treatment, time-stamped
• Spoken Read-back: critical values are repeated and saved only after a "haan"
• Severity and Red Flags: RED / YELLOW / GREEN with alerts like possible shock
• Smart Hospital Match: nearby hospitals from the phone's location with Google Maps directions
• Live ER Pre-alert: patient card and ETA on the Hospital ER Dashboard
• Handover PDF and voice Q&A on arrival

## Try it
1. Open the live app and tap LIVE
2. Say: "Patient male hai, 45 saal, seene mein dard, BP 90 by 60, pulse 120"
3. Confirm the read-back, then open the ER Dashboard and Handover PDF

## Tech
Gemini (Google AI Studio) · React + Vite · Node server · Firestore · Google Cloud Run · OpenStreetMap

## Run locally
npm install
cp .env.example .env   (add your GEMINI_API_KEY)
npm run dev

## Next
Offline sync for dead-zone routes · Gemini Live API streaming · pilot with one ambulance fleet

GoldenHour is decision support only. The paramedic and ER doctor confirm every critical value.
