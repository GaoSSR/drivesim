"""Save portable Blender projects without the editor's local home directory."""
import bpy


def save_blend(path):
    for screen in bpy.data.screens:
        for area in screen.areas:
            for space in area.spaces:
                if space.type == 'FILE_BROWSER' and space.params:
                    # The fixed-length directory field retains bytes after the NUL.
                    space.params.directory = b'/' * len(space.params.directory)
                    space.params.directory = b'//'
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(path), compress=True)
