# Sharing a plan with other users

Home Assistant keeps each person's saved settings separate, and Diorama's
configurations are part of those. So the plan you built is on every device where
**you** sign in, but someone else's account — a family member, or the account
your wall tablet uses — opens the panel to an empty floor.

**Sharing** fixes that. Share a configuration once and every user of your Home
Assistant can pick it from their list, and edits anyone makes reach everyone.

You need this only when more than one Home Assistant *user* opens Diorama.
Several devices signed in as the same user already show the same plans.

## Before you share: who can read it

> **A shared plan can be read without signing in.** Home Assistant serves the
> file from its public `/local/` folder, which has no login check. Anyone who
> can reach your Home Assistant address can fetch it, including from the
> internet if you have remote access turned on.

The file holds the whole configuration: the floor plan, entity names, the names
in your People list, and any map coordinates you calibrated. It does not hold
passwords or tokens, and nobody can control your home with it. If that is more
than you want to expose, don't share — use **Export** and **Import** to give
someone a copy instead (see
[Configurations, notes & offline](configurations.html)).

## Set it up once

A browser can't write files into Home Assistant by itself, so you add one small
command that does it. You need to be able to edit `configuration.yaml`.

1. In your Home Assistant config folder (the one that holds `configuration.yaml`), check there is a folder named `www`. Create it if there isn't.
2. In Diorama, open **Settings ▸ Floor Plan**, find **Shared configurations**, and open **Setup**.
3. Press **⧉ Copy YAML** and paste the block into `configuration.yaml`. If you already have a `shell_command:` section, add only the `diorama_shared_write:` part under it — a second `shell_command:` heading would replace the first.
4. **Restart Home Assistant.** A reload isn't enough if you just created the `www` folder.
5. Back in **Shared configurations**, press **Test write**. The status line should read `Shared storage OK`.

The block assumes your config folder is `/config`, which is right for Home
Assistant OS and container installs. On other installs, change that path near
the end of the block to your real config folder.

## Share a plan

In **Settings ▸ Floor Plan ▸ Shared configurations**, press **Share** next to
the configuration. It gets a `shared` badge, and shows as *(shared)* in the
Configurations list.

On the other account:

1. Open Diorama in **Edit** mode.
2. Go to **Settings ▸ Floor Plan ▸ Configurations** and pick the plan marked *(shared)*.

That account now opens to the shared plan every time. For a wall tablet, do this
once and *then* switch it to its kiosk link — the configuration list isn't
available in Kiosk or View mode.

## Editing together

- Edits save to the shared plan automatically, just like a private one.
- Other open panels pick up a change within about two minutes, or as soon as someone returns to the browser tab. A panel waits if you are in the middle of editing.
- If two people edit at the same time, **the last save wins** and the other person's changes are lost. Take turns for big edits.
- When someone else's changes arrive, your undo history starts over.
- Anyone with a Home Assistant account that can run the command can edit the plan. Kiosk and View modes never save, so a locked tablet can't change it.
- A shared plan can't be deleted. Unshare it first.

### What isn't shared

These stay on each device: the current pan, zoom, and camera position, recorded
[presence history](mmwave.html), and any imported 3D model (OBJ), which has to be
imported again in each browser. Avatar packs you imported yourself *are* included.

## Stop sharing

Press **Unshare**. The plan is copied back into **your** configurations and
disappears from everyone else's list. Only the person who shared it or an
administrator can do this.

> Unsharing does **not** delete the file. It stays readable at its old address
> until you delete it yourself from `www/diorama/shared/` in your config folder.

## If something goes wrong

| What you see | What to do |
|---|---|
| `Write command not configured` | The YAML isn't in `configuration.yaml`, or Home Assistant hasn't been restarted since you added it. |
| The write was accepted but the file did not appear | Look for `shell_command` errors in the Home Assistant log. Check that `www` existed *before* the last restart and that the path at the end of the YAML block is your real config folder. |
| Another user can't see the plan | Have them reload the page. The list is in **Settings ▸ Floor Plan**, in Edit mode only. |
| `Could not read the shared configuration file — not switched` | The file is missing or damaged. Diorama leaves the current plan alone. Someone who still has the plan open can press **Save** to write it again. |
| Sharing never works when the panel is on its own web address | A browser may refuse to read `/local/` from a different address. Use the native Home Assistant panel (see [Getting started](getting-started.html)). |
