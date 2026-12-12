# ![mindspace favicon](./favicon.svg) Mindspace

Mindspace is a visualizer for your thoughts and ideas. Fill it with whatever you
can think of, add some tags and attributes based on how you think about each
item, and Mindspace lays it all out in front of you as colored dots on a plane.
Items which are similar to each other are drawn closer together, and items which
are different get pushed further apart.

Once you have some items in the space, you can select tags and attributes in the
top bar to filter the colored items. In 'Any' mode, items with any of the
selected filters are shown in color. In 'All' mode, only items with all of the
selected filters are colored. You can also invert the filter to color only items
that do _not_ have any of the selected filters.

![demo screenshot of my mindspace layout](./attachments/mindspace_demo.png)

## How to use it

Open the 'New item' dropdown in the top left to get started and add some items.
Items must have a unique name. Descriptions, tags, and attributes are optional,
but you're going to want to add some tags and attributes so you can start
sorting your items.

![the new item form](./attachments/new_item.png)

You can click on any item in the list or space to select it and view its
details. Click on the pencil icon or the details popup to edit the item.

![a selected item](./attachments/selected.png)

When you're adding or editing an item, you can auto-complete existing tags and
attributes by pressing the Tab key or the right arrow. Tags and attributes on an
item appear as chips. Click the X to remove a chip or click on its body to yank
it back into the editor. When you're finished editing, press Enter or click Save
to commit your changes. Click outside the editor or press Escape to discard your
changes.

![the item editor](./attachments/editor.png)

You can archive or delete items from the sidebar list.

Archived items stick around at the bottom of the list for reference but don't
show up in the space as dots. They can be individually restored or deleted.
Deleted items are gone forever.

### Filtering

Select filter in the top bar to color only the items that match the filters. In
'Any' mode (the default) items which match any of the selected filters are
colored.

![multiple filters selected in Any mode](./attachments/filter_any.png)

In 'All' mode, items must match all the selected filters to be colored.

![the same filters selected in All mode](./attachments/filter_all.png)

In addition to filtering on tags, you can filter on attributes. Selecting an
attribute works exactly the same as selecting a tag. You can select the
attribute itself to filter for items which have that attribute, or you can
select specific attribute values to filter only items with the selected values.

![some attribute values selected for filtering](./attachments/filter_attributes.png)

Inverting the filter colors the items which do not match the filter.

![the same filter, inverted](./attachments/filter_inverted.png)

# Privacy

This application runs entirely in your browser. The text you enter into this
application is never transmitted or collected.

This application counts page views using counterapi.dev. Zero information about
you, your browser, or your saved Mindspace layout is ever sent to this service.
