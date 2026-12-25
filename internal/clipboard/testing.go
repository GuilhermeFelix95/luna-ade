//go:build linux && cliptest

package clipboard

/*
#cgo pkg-config: gtk4
#include <gtk/gtk.h>

static int test_init(void) { return gtk_init_check(); }
static void test_pump(void) { while (g_main_context_iteration(NULL, FALSE)) {} }
static void test_put(GdkContentProvider *content) {
	gdk_clipboard_set_content(gdk_display_get_clipboard(gdk_display_get_default()), content);
	g_object_unref(content);
}
static void test_image(void) {
	static const guchar red[16] = {255,0,0,255, 255,0,0,255, 255,0,0,255, 255,0,0,255};
	GBytes *bytes = g_bytes_new_static(red, sizeof red);
	GdkTexture *texture = gdk_memory_texture_new(2, 2, GDK_MEMORY_R8G8B8A8, bytes, 8);
	test_put(gdk_content_provider_new_typed(GDK_TYPE_TEXTURE, texture));
}
static void test_file(const char *path) {
	GFile *file = g_file_new_for_path(path);
	GdkFileList *list = gdk_file_list_new_from_array(&file, 1);
	test_put(gdk_content_provider_new_typed(GDK_TYPE_FILE_LIST, list));
}
*/
import "C"

func testInit() bool          { return C.test_init() != 0 }
func testPump(f func())       { C.test_pump(); f() }
func testPutImage()           { C.test_image() }
func testPutFile(path string) { C.test_file(C.CString(path)) }
