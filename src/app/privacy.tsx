// The privacy policy, inside the app, so it can be read without a connection.
import { Body, H2, Muted, Screen } from '@/components/ui';

export default function Privacy() {
  return (
    <Screen edges={['left', 'right', 'bottom']}>
      <H2>Stitchgrain collects no data</H2>
      <Body>Stitchgrain has no account, no sign-in, no adverts and no analytics. The people who make it never see your photos or your patterns.</Body>

      <H2>Where your patterns are kept</H2>
      <Body>Your patterns, the stitches you have marked and your settings are saved in Stitchgrain&apos;s own storage on this phone. If your phone makes its own backup (for example iCloud Backup), that backup includes them, under your Apple account&apos;s privacy terms.</Body>

      <H2>Your photos</H2>
      <Body>A photo you choose is turned into a chart on this phone; it is never uploaded. Stitchgrain works from a small temporary copy, deletes it once it has been read, and does not keep the photo. What it saves is the finished chart.</Body>

      <H2>When anything leaves the phone</H2>
      <Body>A pattern leaves only when you choose it: a chart you share or print, and a backup file you save. The one thing the app does by itself is ask Apple&apos;s store about your purchase, described below; nothing about your patterns goes with that. Shared files go wherever you pick in the share sheet. Stitchgrain makes a temporary copy for the share sheet and deletes it when sharing ends. Any temporary copy left because the app was closed first is deleted at the next start. A backup holds each pattern with its name, date, chart, threads and fabric, the stitches you have marked, whether you have seen the welcome page, and when the backup was saved.</Body>

      <H2>Buying Pro</H2>
      <Body>Stitchgrain Pro is bought through Apple. Apple handles the payment; Stitchgrain only learns whether this Apple account owns Pro, and remembers that in the phone&apos;s keychain and in a small file in its own storage, so Pro works offline. To check, the app asks Apple&apos;s store whether this account owns Pro, and for its price, when it starts and when you come back to it. Opening the Stitchgrain Pro page asks for the price again.</Body>

      <H2>Ratings</H2>
      <Body>Now and then, after you have kept a chart or marked some stitches, Stitchgrain may ask Apple to show its standard rating prompt, and keeps a note on this phone that it asked. Apple handles any rating you give; Stitchgrain learns nothing about it.</Body>

      <H2>Permissions</H2>
      <Body>Stitchgrain asks for no permissions: no location, no access to your photo library, no notifications. Choosing a photo and restoring a backup both use the phone&apos;s own pickers, which show Stitchgrain only the one you choose.</Body>

      <H2>Deleting your data</H2>
      <Body>Deleting the app removes your patterns and settings from this phone, except a small note in the phone&apos;s keychain saying whether this phone has Pro, which can stay until the phone is reset. Files you shared elsewhere, and your phone&apos;s own backups, are not touched.</Body>

      <Muted>Last updated 20 December 2026.</Muted>
    </Screen>
  );
}
