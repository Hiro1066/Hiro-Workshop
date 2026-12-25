# Hiro’s Workshop

## Publish with GitHub and Render

1. Create a private repository at https://github.com/new. Leave it empty. In the new repository select “uploading an existing file”. Drag in all the extracted files and folders. Commit to main. Check that render.yaml and package.json appear at the repository root alongside public, private and test.
2. Open https://dashboard.render.com/blueprints and create a Blueprint. Connect GitHub and allow access to this private repository. Select its main branch. The included render.yaml configures a paid Starter Node web service with a 1 GB persistent disk.
3. In the Render prompts, set HIRO_PASSWORD for Hiro (admin) and AJ_PASSWORD for Aj (viewer). Use different, unique passwords of 16–256 characters. Keep these in your password manager. Never save them in GitHub. Review the displayed cost before deploying.
4. Open the resulting HTTPS service URL. Verify Hiro can edit, then sign out and verify Aj can only browse. In a signed-out private window, /api/archive and /media/background.opus should both return 401. Anyone with the site address can reach the sign-in page. Share the URL and individual credentials privately.

## Operation

Keep repository access restricted to trusted maintainers. The private folder contains the supplied archive snapshot and audio. Repository readers can access them directly. Only share material you have permission to share. The 836 entries came from the previous workshop ZIP. Changes made separately on your computer are outside this snapshot. The server uses the snapshot until the first edit, then reads /var/data/archive.json on the disk. Back up that file before replacing the service or disk. Keep one instance. Restarting clears sessions. Change passwords through the Render environment and restart.

The folder sound plays during the opening animation. Background audio requires sign-in and fades in once the folder effect has finished. Browser autoplay rules may delay audio until a user interaction. The GOAT diamond indicates the supplied guide’s community rating. External destinations have not been independently checked.

Use npm test with Node 24 to check the server using generated test credentials and a temporary data directory. Never deploy the archive as static files. GitHub Pages cannot run the Node authentication service.
