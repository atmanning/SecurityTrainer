# Security Trainer

Hands-on security practice for a college course. There is one kind of case for each of the 15 modules in Ciampa's *CompTIA Security+ Guide to Network Security Fundamentals*, 8th edition. Students read logs, write firewall rules, inspect certificates and rank vulnerabilities. Teachers see every answer.

All cases are original. No text or questions come from the textbook.

## Put it on Render

1. In Render, choose **New > Blueprint** and select this repository. Render reads `render.yaml` and creates the site and its database.
2. When the deploy finishes, open the **security-trainer** service, then **Environment**, and copy the value of `TEACHER_SETUP_CODE`.
3. Open the site, choose **Teacher setup**, and create your account with that code.
4. Add a class. Give students the class code so that they can create their own logins.

**Change the database plan before students earn grades.** A free Render database stops working after 30 days. In `render.yaml`, change the database plan from `free` to `0.1c-256mb`, then push. The free web plan also sleeps after 15 idle minutes and takes about a minute to wake. Open the site shortly before class, or use the `0.5c-512mb` plan.

## The cases

| Module | Case | What students do |
| --- | --- | --- |
| 1 | Breach board | Identify the threat actor and what was lost |
| 2 | Inbox autopsy | Mark the evidence of phishing in an email |
| 3 | Key desk | Choose the right key for each job |
| 4 | Certificate gate | Decide which certificates to trust |
| 5 | Process triage | Find malware in a process list |
| 6 | Fleet check | Enforce a mobile device policy |
| 7 | Access matrix | Assign least privilege |
| 8 | Log hunt | Read an attack in a login log |
| 9 | Firewall builder | Write rules that are tested with 60 or more connections |
| 10 | Airspace survey | Find rogue and evil twin access points |
| 11 | Cloud lockdown | Fix risky cloud settings |
| 12 | Patch queue | Rank vulnerabilities by real risk |
| 13 | Recovery clock | Work out data loss and recovery time |
| 14 | Change board | Review change requests |
| 15 | Risk ledger | Calculate SLE and ALE, and judge a control |

Each case has three levels. A score of 80 opens the next one.

## What makes it hard to hand to an AI

No website can stop a determined student from using AI at home. This one makes it slow and unrewarding there, and gives you a supervised score to compare.

- **Every case is generated.** Two students almost never see the same one, so answers can't be shared.
- **Answers stay on the server.** They are not in the page, even for someone who reads its code.
- **The work is done on the page.** Students build, sort and mark things. There is no essay to paste.
- **A timed question follows each case.** It is about the student's own work, such as "which of your rules decides this connection?"
- **One lucky case is worth little.** The practice mark is the best average of three cases in a row, and missing cases count as zero.
- **A case can't be swapped for an easier one.** It stays open until it is finished, given up or out of time.
- **Checkpoints happen in class.** You start one, read the code aloud and walk around the room. Each student gets one try at a new case.
- **"Talk" compares the two.** It appears when practice is 25 or more points above checkpoint work on the same modules.
- **"Ask in person" gives you two unused questions** about any case, with answers.

**Suggested grading:** let checkpoints carry most of the points, and count practice for a little. "Talk", time spent and page exits are reasons for a conversation. They do not prove cheating.

"Allow only the network that I am on now" compares public internet addresses. It stops most outside logins, but a campus VPN or a shared address can defeat it. Try it once from the classroom before you rely on it.

## Grades

**Download grades** gives a CSV file with practice marks and checkpoint scores, which you can copy into Populi or Moodle. The site does not send grades to either one by itself.

## Accessibility and privacy

- Give any student 1.25 to 3 times the normal time on the student's page. It applies to cases, timed questions and checkpoints.
- Everything works with a keyboard. Ranking uses buttons, not dragging.
- The site stores a name, a username, a scrambled password and the student's work. It does not ask for email, ID numbers or birth dates.
- Deleting a student deletes all of that student's work.

## Run it on your own computer

You need Node 22 or newer and PostgreSQL.

```sh
npm install
export DATABASE_URL=postgres://user:password@localhost/trainer
export TEACHER_SETUP_CODE=choose-something-long
npm start
```

Then open http://localhost:3000.

## Tests

```sh
TEST_DATABASE_URL=postgres://user:password@localhost/empty_test_database npm test
```

Use a new, empty database each time. The tests solve 1,200 generated cases for each module, then check logins, privacy, time limits, checkpoints and grades.

## Add or change a case

Cases live in `src/challenges/`. Each one has three functions:

- `make(rng, level)` returns what the student sees, plus a `secret` that stays on the server.
- `grade(secret, answer)` returns a score from 0 to 1, with notes.
- `follow(secret, answer, rng)` returns the timed question.
