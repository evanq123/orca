# Gemini API project budget in Orca

The desktop app can display the latest Google Cloud Billing budget report across all Gemini API keys and clients in one project. The target is an alert threshold. It does not enforce a spending limit or tell you how much prepaid credit remains. No separate server is needed. Connecting is optional.

## 1. Identify the project

Match the key in [AI Studio](https://aistudio.google.com/api-keys) to the exact project ID behind **Default Gemini Project**. In [Cloud Billing Reports](https://console.cloud.google.com/billing/reports), verify the billing account, project, Gemini API service and currency. Only use this setup with a monthly USD budget. A project display name can be ambiguous. If the service is missing, wait for it to appear and verify that Google reports your usage there.

## 2. Create one pull subscription

An operator with permission to manage the project and budget can run these commands in Cloud Shell. Replace the project ID. Skip any existing resources after checking their settings. Each independent installation needs a separate subscription, since consumers of the same subscription divide the messages. Limit publishers to Cloud Billing and trusted administrators.

```bash
PROJECT_ID='replace-with-project-id'
TOPIC=orca-gemini-budget-alerts
SUB=orca-gemini-budget-sub
SA="orca-budget-reader@${PROJECT_ID}.iam.gserviceaccount.com"
gcloud services enable pubsub.googleapis.com billingbudgets.googleapis.com \
  iam.googleapis.com iamcredentials.googleapis.com --project="$PROJECT_ID"
gcloud pubsub topics create "$TOPIC" --project="$PROJECT_ID"
gcloud pubsub subscriptions create "$SUB" --project="$PROJECT_ID" \
  --topic="$TOPIC" --ack-deadline=30 --message-retention-duration=7d \
  --expiration-period=never
gcloud iam service-accounts create orca-budget-reader \
  --display-name='Orca Budget Reader' --project="$PROJECT_ID"
gcloud pubsub subscriptions add-iam-policy-binding "$SUB" --project="$PROJECT_ID" \
  --member="serviceAccount:$SA" --role=roles/pubsub.subscriber
printf 'Subscription for Orca  projects/%s/subscriptions/%s\n' "$PROJECT_ID" "$SUB"
```

Grant [Pub/Sub Subscriber](https://docs.cloud.google.com/pubsub/docs/access-control) on this subscription alone. Keep billing administrator privileges off the subscriber identity. Normal Cloud charges for messaging and other resources can apply.

## 3. Attach a Cloud Billing budget

In [Budgets & alerts](https://console.cloud.google.com/billing/budgets), create **Gemini API Monthly**. Select calendar month, the single verified project, the Gemini API service only and a fixed **$15 USD** target or your preferred amount. Deselect every **Savings** option to track [gross cost before credits](https://docs.cloud.google.com/billing/docs/how-to/budgets). Keep your preferred email settings. Under **Actions**, connect the topic from step 2 and allow Cloud Billing to publish. Save.

Copy the billing account ID and budget ID privately. The budget ID is the last part of the resource name shown by this command.

```bash
gcloud billing budgets list --billing-account='replace-with-billing-account-id' \
  --format='table(displayName,name)'
```

Orca matches the account and budget IDs in [budget messages](https://docs.cloud.google.com/billing/docs/how-to/budgets-programmatic-notifications). The message omits the project and service filter and savings settings. Verify these yourself, including after editing the budget. Avoid publishing fake data to this topic. A publisher could spoof the numeric fields and identifiers.

## 4. Choose a dedicated credential on the desktop

**Service account impersonation** avoids creating a permanent service account key. In Cloud Shell grant your login permission on this particular service account if allowed by your organization.

```bash
gcloud iam service-accounts add-iam-policy-binding "$SA" --project="$PROJECT_ID" \
  --member='user:replace-with-your-google-email' \
  --role=roles/iam.serviceAccountTokenCreator
```

On the machine running Orca, use the [Google Cloud CLI](https://docs.cloud.google.com/docs/authentication/use-service-account-impersonation) in an isolated configuration. Run these commands as your normal user. Replace the ID again.

```bash
(
  umask 077
  export CLOUDSDK_CONFIG="$HOME/.config/orca/gemini-subscriber"
  mkdir -p "$CLOUDSDK_CONFIG"
  PROJECT_ID='replace-with-project-id'
  gcloud auth application-default login \
    --impersonate-service-account="orca-budget-reader@${PROJECT_ID}.iam.gserviceaccount.com"
)
```

Choose the generated **application_default_credentials.json** from that directory. An impersonated file contains a refresh credential for the source Google user. Its authority can exceed the subscription role. Use a dedicated low-privilege source identity where possible. Keep the file private, outside Git and outside the normal application default credentials location. Never share a subscriber file with agents or paste it into chat.

**Alternative** if permitted by your organization, select a dedicated service account JSON key for the same subscription-only subscriber. This is a long-lived secret. Keep it in an owner-only directory with file permissions 0600, rotate it and revoke it when no longer needed. Do not select a normal user ADC file, an Antigravity file or a Gemini API key.

## 5. Connect and check

1. Quit and reopen the updated desktop app. Unlock the OS secret store. Open **Settings → Stats & Usage → Gemini API budget → Set up Pub/Sub** on the local computer.
2. Enter the billed project ID, full subscription path, billing account ID and budget ID. Enable **Estimate Orca spending between Google reports** only if your Orca Gemini key belongs to that project. You can change this setting on the connected budget without providing credentials again.
3. Click **Choose credentials and connect** and pick the file from step 4. Orca stores an OS-protected copy in your local profile. It reconnects on startup. Orca checks the subscriber's permission when connecting. **Connected** with a waiting message means it has access but has not received a matching current-month report yet.
4. Open **Usage → Antigravity** in the bottom bar. Select **Gemini API key** to view the budget card and use the key for new chats. Google publishes several times a day, including periods with no spend. The first report can take hours. Compare the result with Cloud Billing Reports for the same month, service, project, and gross costs. Allow for reporting lag.

**Google published** dates the amount. **Last Pub/Sub receipt** shows when Orca received a valid matching delivery, including a repeat. Reconnecting cannot ask Google to generate a report. The meter rolls over at midnight Pacific time on the first of the month. A stale amount is the last current-month report while disconnected, after an error or after 24 hours without a newer publication. While Orca is closed the subscription retains unacknowledged reports for up to seven days with this setup.

### Reading the striped estimate

Solid fill represents the Google Cloud project total. Stripes extend it by the estimated cost of completed Gemini API turns in new local Orca chats since the report's publication time. The ≈ symbol marks the combined total. When the next report arrives, Orca drops estimates through its publication time and keeps later turns. This cutoff is approximate. The total can decrease while Google's billing data catches up. CLI activity, other apps, signed-in Google quota and remote chats are excluded from the local estimate.

Orca applies [standard Gemini text rates](https://ai.google.dev/gemini-api/docs/pricing) to turn token counts when available. Otherwise it estimates each step from the context size and streamed text at about four characters per token. Hidden reasoning, caching, tool calls, attachments and price changes can affect accuracy. Turns without a supported model or usable counts appear as unpriced. The meter stops at 100% and the dollar total can exceed the target.

The local budget ledger records hashed turn identifiers, completion times and estimated costs. It stores no prompt or reply text. Replacing the Gemini key disables attribution until you confirm the project again.

Hover over a control or focus it with Tab to see its label. The pause icon stops updates and keeps your setup. Use the play icon to resume, the circular arrows to reconnect and the pencil to edit. The broken link opens a confirmation before removing the saved connection and current budget cache. The source credential file and Google resources remain. Remove the IAM grant or revoke the dedicated key separately if retiring this setup.

## Antigravity sign-in and quota

Use the official CLI, version 1.6.2 or newer for native chat. One host Google sign-in is shared with the CLI. Changing that login can affect other sessions. Sign in through Orca or use `agy login` on the host. Orca leaves keyring and file-backed sign-in to agy. The previous saved-account vault and copies in old chat folders are ignored and may still be sensitive. No automatic cleanup is performed. Revoke obsolete grants with Google if needed.

In **Settings → AI Accounts → Antigravity**, the account count includes the Google login reported by `agy login --status` and the Gemini key when present. Switch with the arrows in Settings or select a row under **Usage → Antigravity → Accounts**. The active method persists for new chats. Selecting the API key leaves the CLI signed in to Google. Changing the Google login replaces the one shared with the CLI.

Enable Antigravity in Usage and refresh while signed in through Google to populate the new host quota cache. In API-key mode the last successful host reading may appear with its original time. It does not identify a user. Use the trash icon by the quota timestamp in Stats & Usage to forget the cached reading before sharing the computer. Older isolated chats can require a new chat. Their transcripts are retained. Use the official CLI for Enterprise sign-in if Orca cannot verify the selected project. Keep personal access private and review [Antigravity's additional terms](https://antigravity.google/terms/) and applicable administrator policies.
