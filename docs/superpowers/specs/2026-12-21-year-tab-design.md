# Year tab: design

**Status:** approved 21 December 2026.

## Why
The year planner PDF holds the big picture for a year: looking back at the last one, deciding who to be, mapping goals across the person's areas, and a check-in each month. In the app it sits next to the daily and 90-day planning, and the year feeds the 90 days instead of living in a separate document.

## Goals
- A sixth tab, Year, with sections: Start here, Last year, Who, Goals, Life, Quarters, Review.
- Start here: the four pages to do when short on time (last year on a page, three years on, goal map, the year in one line), with a dot per page that fills once half its boxes have something in them.
- Every page is a set of boxes that save as you type, the same way Close the day does, and keep unsaved words if the app stops.
- Goal map: one box per area from Settings. Each line in a box can be sent to Goals as an idea, so the head to head picks from it.
- Quarters: one goal, what done looks like, what to say no to, a milestone per month, area scores, then each month's plan and look-back.
- Monthly check-in in the Sunday review: when the week's Sunday is the last one in its month, the review gets an extra step with that month's look-back and the next month's plan. (Decided while building: both on the last Sunday, so it is one sitting and nothing is missed.)
- Money: a year's cost of living in US dollars with a total, and income, spent, saved, assets and debts by month, with net worth worked out and drawn as a line.
- Bingo: 24 small adventures to tick off, plus a prize.
- Your AI can read the year: a read_year tool, and the year in the copy-paste request.

## Non-goals
Vision board pictures (needs uploads), the daily movement grid (Habits covers it), the worksheets, goal sheets (Goals covers them), AI changes to year pages.

## Approach
One table of year pages, keyed by year and page, each holding a flat set of fields. One shared description of the pages (`shared/year.js`) drives validation on the server and drawing in the browser, so the two can't drift. Field kinds: text, money (a number or empty), score (1 to 10 or empty), done (true or false), state (done, moving, stuck or empty).

Approaches considered: a full copy of the 56 pages (too much to fill in, much of it duplicates Goals, Sunday and Habits); only the four short-on-time pages (loses the monthly rhythm, which is what keeps a year plan alive); a workbook tab tied into Goals and Sunday (chosen).

## Constraints
Same as the app: light background, line graphs never bars, weeks Monday to Sunday with the review on Sunday, US dollars, plain English, no data or wording from the person's own plan or from the planner creator. Scores 1 to 10, as on Sunday.

## The year shown
In December, the year about to start; otherwise the current year. Arrows move a year at a time. "Last year" is the year before the one shown.
