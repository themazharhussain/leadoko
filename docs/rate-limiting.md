# Rate limits

Only the calls we use. "Our limit" is about half the provider's limit, so retries and a second job still fit.
Read the source before changing a number.

## Gmail API

Source: https://developers.google.com/workspace/gmail/api/reference/quota

Provider limit: **6,000 units a minute per mailbox**, 1,200,000 a minute for the whole app. Each call costs units.
Our limit: **3,000 units a minute per mailbox**.

| Call                                   | What for                                         | Units |
| -------------------------------------- | ------------------------------------------------ | ----- |
| `messages.send`                        | send an email                                    | 100   |
| `messages.get` (`format=metadata`)     | read headers, find a warm-up email, check labels | 20    |
| `messages.get` (`format=raw` / `full`) | read a reply or bounce body                      | 60    |
| `history.list`                         | what is new since the last check                 | 2     |
| `getProfile`                           | starting `historyId`                             | 1     |
| `messages.modify`                      | read, important, star, move out of spam, file    | 5     |
| `labels.list`                          | find the warm-up folder                          | 1     |
| `labels.create`                        | make the warm-up folder                          | 5     |

## Microsoft Graph (Outlook mail)

Source: https://learn.microsoft.com/en-us/graph/throttling-limits (Outlook service limits)

Every call below shares one limit per app per mailbox. Over it, Graph answers 429 with `Retry-After`.

|                        | Provider limit                   | Our limit           |
| ---------------------- | -------------------------------- | ------------------- |
| Requests               | 10,000 in 10 minutes per mailbox | 5,000 in 10 minutes |
| Calls at the same time | 4 per mailbox                    | 2                   |
| Uploads                | 150 MB in 5 minutes per mailbox  | 75 MB               |
| Whole app              | 130,000 requests in 10 seconds   | not a concern yet   |

| Call                                                | What for                         |
| --------------------------------------------------- | -------------------------------- |
| `GET /me`                                           | read the real address on connect |
| `POST /messages`, `POST /messages/{id}/createReply` | make the draft or reply          |
| `POST /messages/{id}/send`                          | send it                          |
| `GET /mailFolders/{folder}/messages/delta`          | what is new since the last check |
| `GET /messages/{id}`                                | read headers or body             |
| `PATCH /messages/{id}`                              | read, flag                       |
| `POST /messages/{id}/move`                          | move out of junk, file           |
| `GET` / `POST /mailFolders`                         | find or make the warm-up folder  |

## Hunter

Source: https://hunter.io/api-documentation/v2

Over the rate limit, Hunter answers **403**. **429** means the plan's usage limit is reached: stop finding and alert us.

| Endpoint      | What for                                         | Provider limit            | Our limit                |
| ------------- | ------------------------------------------------ | ------------------------- | ------------------------ |
| Discover      | find companies that match a brief                | 5 a second, 50 a minute   | 2 a second, 25 a minute  |
| Domain Search | find the people and emails at a company's domain | 15 a second, 500 a minute | 5 a second, 250 a minute |

## MillionVerifier

Source: https://help.millionverifier.com/email-verification-api/real-time-api

The limit is per account, so every engine using our API key shares it.

| Endpoint                      | What for                                 | Provider limit           | Our limit   |
| ----------------------------- | ---------------------------------------- | ------------------------ | ----------- |
| Single verify (real-time API) | check an address exists before we use it | 160 a second per account | 20 a second |

## Zapmail

Source: https://docs.zapmail.ai (Rate Limit page)

The limits are per account, so every workspace (`x-workspace-key`) shares them.

| Endpoint                 | What for                                  | Provider limit           | Our limit                           |
| ------------------------ | ----------------------------------------- | ------------------------ | ----------------------------------- |
| All requests             | buying domains and inboxes, status checks | 5 a second, 200 a minute | 2 a second, 100 a minute            |
| Domain search            | checking a name before we register it     | 100 every 30 minutes     | 50 every 30 minutes                 |
| Mailbox list (re-export) | read an inbox's credentials to connect it | 3 per mailbox per week   | 1 per mailbox: read once, then seal |
