//go:build linux

// Package clipboard reads what the webview hides from the page: WebKitGTK
// before 2.54.1 gives a paste event neither copied images nor copied files.
package clipboard

/*
#cgo pkg-config: gtk4
#include <gtk/gtk.h>

typedef struct {
	gint done;
	GBytes *png;
	GPtrArray *paths;
	GCancellable *cancel;
} LunaClip;

static void got_files(GObject *source, GAsyncResult *result, gpointer data) {
	LunaClip *clip = data;
	const GValue *value = gdk_clipboard_read_value_finish(GDK_CLIPBOARD(source), result, NULL);
	if (value != NULL) {
		GSList *files = gdk_file_list_get_files(g_value_get_boxed(value));
		for (GSList *l = files; l != NULL; l = l->next) {
			char *path = g_file_get_path(l->data);
			if (path != NULL) g_ptr_array_add(clip->paths, path);
		}
		g_slist_free(files);
	}
	g_atomic_int_set(&clip->done, 1);
}

static void got_image(GObject *source, GAsyncResult *result, gpointer data) {
	LunaClip *clip = data;
	GdkTexture *texture = gdk_clipboard_read_texture_finish(GDK_CLIPBOARD(source), result, NULL);
	if (texture != NULL) {
		clip->png = gdk_texture_save_to_png_bytes(texture);
		g_object_unref(texture);
	}
	g_atomic_int_set(&clip->done, 1);
}

static LunaClip *luna_clip_new(void) {
	LunaClip *clip = g_new0(LunaClip, 1);
	clip->paths = g_ptr_array_new_with_free_func(g_free);
	clip->cancel = g_cancellable_new();
	return clip;
}

// Must run on the GTK thread. Copied files win over their thumbnail.
static void luna_clip_read(LunaClip *clip) {
	GdkDisplay *display = gdk_display_get_default();
	if (display == NULL) {
		g_atomic_int_set(&clip->done, 1);
		return;
	}
	GdkClipboard *board = gdk_display_get_clipboard(display);
	GdkContentFormats *formats = gdk_content_formats_union_deserialize_gtypes(
		gdk_content_formats_ref(gdk_clipboard_get_formats(board)));
	if (gdk_content_formats_contain_gtype(formats, GDK_TYPE_FILE_LIST)) {
		gdk_clipboard_read_value_async(board, GDK_TYPE_FILE_LIST, G_PRIORITY_DEFAULT,
			clip->cancel, got_files, clip);
	} else {
		gdk_clipboard_read_texture_async(board, clip->cancel, got_image, clip);
	}
	gdk_content_formats_unref(formats);
}

static void luna_clip_free(LunaClip *clip) {
	if (clip->png != NULL) g_bytes_unref(clip->png);
	g_ptr_array_unref(clip->paths);
	g_object_unref(clip->cancel);
	g_free(clip);
}
*/
import "C"

import (
	"time"
	"unsafe"
)

// Content is what the clipboard holds besides text: files, or else an image.
type Content struct {
	Files []string
	PNG   []byte
}

// patience is how long the owner of the clipboard has to answer.
const patience = 3 * time.Second

// Read asks the clipboard. onMain runs a function on the GTK thread and waits.
func Read(onMain func(func())) Content {
	clip := C.luna_clip_new()
	onMain(func() { C.luna_clip_read(clip) })
	for deadline := time.Now().Add(patience); C.g_atomic_int_get(&clip.done) == 0; time.Sleep(10 * time.Millisecond) {
		if time.Now().After(deadline) {
			C.g_cancellable_cancel(clip.cancel) // the callback still comes, and ends the wait
		}
		onMain(func() {})
	}
	defer C.luna_clip_free(clip)
	var out Content
	for _, path := range unsafe.Slice(clip.paths.pdata, int(clip.paths.len)) {
		out.Files = append(out.Files, C.GoString((*C.char)(path)))
	}
	if clip.png != nil {
		var size C.gsize
		data := C.g_bytes_get_data(clip.png, &size)
		out.PNG = C.GoBytes(unsafe.Pointer(data), C.int(size))
	}
	return out
}
