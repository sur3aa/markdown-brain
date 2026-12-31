---
type: weekly
created: {{date}}
---

# {{title}}

## Progress

## Still open

```tasks
not done
path does not include 90 - Templates
path does not include 99 - System
sort by due
limit 30
```

## Done in the last 7 days

```tasks
done after 7 days ago
path does not include 99 - System
limit 40
```

## Project status

```base
filters:
  and:
    - 'type == "project"'
    - 'status == "active"'
formulas:
  bar: '"█".repeat((number(progress) / 10).floor()) + "░".repeat(10 - (number(progress) / 10).floor()) + " " + number(progress).toString() + "%"'
properties:
  file.name:
    displayName: "Project"
  note.status:
    displayName: "Status"
  note.focus:
    displayName: "Current focus"
  note.deadline:
    displayName: "Deadline"
  formula.bar:
    displayName: "Progress"
views:
  - type: table
    name: Projects
    order:
      - file.name
      - status
      - focus
      - deadline
      - formula.bar
```

## Goals

## Problems

## Next week's priorities

- [ ] 

Up: [[Reviews Index]]
