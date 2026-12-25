# Adding Foyer to Claude

Claude can look in Foyer and change things in it, as you: ask what's on this week, have it plan a dinner in a document, or tell it to add what's missing to the shopping list. It works in Claude on the web, on a phone and on a computer, and what it does shows as yours to the others in the household.

## On the web and on a phone

Add it once on the web, and it's there in Claude's phone app too, for the same Claude account:

1. Open [Claude's connectors](https://claude.ai/customize/connectors), choose **Add**, then **Add custom connector**.
2. Give it the address of your Foyer with `/mcp` after it, such as `https://foyer.<subdomain>.workers.dev/mcp`, and choose **Continue**. Foyer shows the whole address in **Settings**, under **Connected apps**, ready to copy.
3. Call it Foyer. If Claude asks for a sign-in method, choose **OAuth**, then **Claude's OAuth client (CIMD)**. Choose **Add**, and **Connect** if it isn't connecting yet.
4. Foyer opens and asks whether to connect Claude. Sign in first if you have to. Check that the answer goes to `claude.ai`, then choose **Connect**.

Claude's free plan allows one connector of your own.

In a conversation, the **+** button lists your connectors, to turn Foyer on or off there. Then ask, such as "What do I have to do today in Foyer?".

## In Claude Code

Run these on the computer, and choose **Connect** on the page that opens:

```bash
claude mcp add --transport http foyer https://foyer.<subdomain>.workers.dev/mcp
claude mcp login foyer
```

An agent that can run commands can also use [the command line](../decisions/how-does-the-command-line-work.md), `foyer`, which does the same and can also add and save pictures.

## What Claude can do

It can do everything you can, in every space you see, private ones included, but for a few things: it can't share a space, connect Google Calendar, or add and remove connected apps. Nor can it add, save or look at pictures, but it can read the words in them, such as what a receipt says, from an hour or so after they're added.

It has three tools. **Look in Foyer** and **Read how Foyer works** never change anything, so you can let Claude always use them. **Change something in Foyer** does, so keep Claude asking you before it uses that one until you trust how it works.

## Seeing and undoing what it did

In Foyer, open **Settings**, then **Connected apps**, and choose Claude. It lists what Claude did in the last 30 days, each with **Undo**, and **Remove** disconnects it at once. Claude also has to connect again after 90 days without use, or after the household is restored.

All connected apps together get a share of the household's free plan each day. When it's used up, Claude says when it starts again, and Foyer goes on working for everyone.
