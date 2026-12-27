# Releasing Gloam

The source is ready to build. A download that opens on other people's Macs also needs Apple's checks, which use the owner's own account.

1. In Xcode, Settings, Accounts, create a **Developer ID Application** certificate (needs the paid Apple Developer Program).
2. Save a notarisation login once: `xcrun notarytool store-credentials gloam`. It asks for an Apple ID and an app password.
3. Raise `version` in `ext/static/manifest.json` and add it to `CHANGELOG.md`.
4. Build with that certificate: `GLOAM_IDENTITY="Developer ID Application: ..." scripts/install.sh --local --build-only`
5. Zip it: `ditto -c -k --keepParent build/Gloam.app build/Gloam.zip`
6. Send it to Apple: `xcrun notarytool submit build/Gloam.zip --keychain-profile gloam --wait`
7. Attach the ticket: `xcrun stapler staple build/Gloam.app`, then zip again.
8. Check it: `spctl -a -vv build/Gloam.app` should say `source=Notarized Developer ID`.
9. Create the GitHub release and attach the zip.

Steps 1, 2, 6 and 7 have not been tried for Gloam yet.
