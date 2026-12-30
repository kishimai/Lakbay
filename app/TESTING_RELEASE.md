# Sending Lakbay to testers

Builds run on Expo's servers (EAS), so iPhone builds work from Windows. Run every
command from the `app` folder, on `main`, with Node.js installed.

## Once: set up the project

```sh
npm ci
npx eas-cli@latest login
npx eas-cli@latest init
```

`init` creates the Expo project and writes its ID into `app.json`. Commit that change.

## iPhone, through TestFlight

Needs a paid [Apple Developer Program](https://developer.apple.com/programs/) membership.
It does not need the Google Maps key, because the app uses Apple Maps on iPhone.

1. Build and upload. Sign in to Apple when asked, and let EAS create the certificates.

   ```sh
   npx eas-cli@latest build --platform ios --profile production --auto-submit
   ```

2. Wait for Apple's email saying the build has been processed.
3. In [App Store Connect](https://appstoreconnect.apple.com), open the app, then
   TestFlight, and create an internal testing group with yourself in it.
4. Install the TestFlight app on the iPhone and accept the invitation.

Internal testers are people on your App Store Connect team, up to 100, with no Apple
review. Anyone else is an external tester, up to 10,000: the first build for them goes
through Beta App Review, and Apple needs a feedback email and a test login.
Each build stops working after 90 days.

## Android

1. Create a key in the [Google Maps console](https://console.cloud.google.com/google/maps-apis)
   with Maps SDK for Android enabled.
2. Store it for both kinds of build. Never commit it.

   ```sh
   npx eas-cli@latest env:set --name GOOGLE_MAPS_ANDROID_API_KEY --value <key> --environment preview --environment production --visibility sensitive
   ```

3. Make an app file (APK) that testers install from a link, without Google Play:

   ```sh
   npx eas-cli@latest build --platform android --profile preview
   ```

4. Restrict the key to the package `com.lakbay.app` and the signing certificate's SHA-1,
   shown by `npx eas-cli@latest credentials --platform android`. Google Play re-signs the
   app, so also add the app signing certificate's SHA-1 from Play Console once it is there.

For Google Play's internal testing track (up to 100 testers), create the app in Play
Console, give EAS a [service account key](https://docs.expo.dev/submit/android/), then run:

```sh
npx eas-cli@latest build --platform android --profile production --auto-submit
```

Uploads go to internal testing only. Nothing here publishes to the public.

## Before each round

- Testers use the live Supabase database. Anything they submit is real data.
- Change `version` in `app.json` when testers should see a new version number. Build
  numbers go up by themselves.
