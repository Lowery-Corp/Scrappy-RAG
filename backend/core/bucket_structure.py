"""Small, copy-on-write updates to the stored MinIO tree."""

from copy import deepcopy

from core.storage_paths import normalize_user_storage_path


def change_bucket_structure(
    structure: dict,
    action: str,
    source: str,
    destination: str | None = None,
    is_folder: bool = False,
) -> dict:
    tree = deepcopy(structure)

    def parts(path: str) -> list[str]:
        components = normalize_user_storage_path(path).strip("/").split("/")
        if components[0] == "home":
            components = components[1:]
        if not components:
            raise ValueError("A path within home is required")
        return components

    def parent(path_parts: list[str], create: bool) -> dict:
        node = tree
        for component in path_parts[:-1]:
            if create:
                node = node.setdefault(component, {})
            else:
                node = node[component]
            if not isinstance(node, dict):
                raise ValueError("Path parent is a file")
        return node

    source_parts = parts(source)
    if action == "add":
        target_parent = parent(source_parts, True)
        if is_folder:
            target_parent.setdefault(source_parts[-1], {})
        else:
            target_parent[source_parts[-1]] = None
    elif action == "remove":
        try:
            parent(source_parts, False).pop(source_parts[-1], None)
        except KeyError:
            pass
    elif action == "move" and destination:
        source_parent = parent(source_parts, False)
        value = source_parent[source_parts[-1]]
        destination_parts = parts(destination)
        parent(destination_parts, True)[destination_parts[-1]] = value
        del source_parent[source_parts[-1]]
    else:
        raise ValueError("Invalid bucket structure change")
    return tree
